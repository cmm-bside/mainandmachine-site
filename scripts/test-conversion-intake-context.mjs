// Local-only requests to the production handlers. D1 is in memory, mail is intercepted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { onRequest as plan } from "../functions/api/workflow-plan.js";
import { onRequestPost as callback } from "../functions/api/book-assessment.js";
import { normalizeIntakeContext } from "../emails/intake-context.js";

const contact = { name: "Example Pat", company: "Sample Workshop", email: "pat@example.test" };
const context = {
  utm_source: "revnu", utm_medium: "email", utm_campaign: "pilot-01", utm_content: "calls.v2~test",
  offer: "sales-follow-up", demoAction: "call-scheduled", payments: true,
};

function input() {
  return {
    ...contact, workflow: "We have to call people about open estimates.", workflowType: "other",
    tools: "Unknown", requestId: crypto.randomUUID(), startedAt: Date.now() - 60000,
    submittedAt: new Date().toISOString(), context,
  };
}

function harness(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["0001_workflow_intake.sql", "0002_workflow_intake_recovery_alert.sql"]) {
    db.exec(readFileSync(new URL("../db/migrations/" + file, import.meta.url), "utf8"));
  }
  const env = {
    RESEND_API_KEY: "dummy", LEAD_NOTIFY_TO: "advisor@example.test",
    WORKFLOW_INTAKE: { prepare(sql) {
      const statement = db.prepare(sql);
      return { bind: (...args) => ({
        first: () => statement.get(...args) || null,
        run: () => ({ meta: { changes: statement.run(...args).changes } }),
      }) };
    } },
  };
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    assert.match(url, /^https:\/\/api\.resend\.com\/emails(?:\/batch)?$/);
    const message = JSON.parse(body);
    if (Array.isArray(message)) sent.push(...message);
    else sent.push(message);
    return Response.json(url.endsWith("/batch") ? { data: [{ id: "first" }, { id: "second" }] } : { id: "single" });
  });
  const post = async (handler, body) => {
    const request = new Request("https://example.test/api/" + (handler === plan ? "workflow-plan" : "book-assessment"), {
      method: "POST", headers: { origin: "https://example.test", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const response = await handler({ request, env });
    return { status: response.status, json: await response.json() };
  };
  const saved = () => db.prepare("SELECT * FROM workflow_intakes").get();
  return { post, sent, saved };
}

function checkNotices([advisor, customer], reference) {
  assert.equal(advisor.reply_to, contact.email);
  assert.deepEqual(customer.to, [contact.email]);
  for (const format of ["html", "text"]) {
    for (const value of [reference, "Sales Follow-Up", "Paying in stages", "call-scheduled", "revnu", "email", "pilot-01", "calls.v2~test"]) {
      assert.ok(advisor[format].includes(value), value);
    }
    assert.doesNotMatch(customer[format], /utm_|revnu|pilot-01|calls\.v2|call-scheduled/i);
  }
  assert.match(advisor.text, /Medium: email/);
  for (const message of [advisor, customer]) {
    assert.doesNotMatch(message.subject, /Example Pat|Sample Workshop|@|revnu|pilot-01|calls\.v2|call-scheduled/i);
  }
}

test("workflow context survives durable storage and retries without leaking campaign tags to the requester", async t => {
  const { post, sent, saved } = harness(t);
  const body = input();
  const first = await post(plan, body);
  assert.equal(first.status, 200);
  assert.equal(first.json.emailStatus, "queued");
  assert.deepEqual(JSON.parse(saved().payload_json).context, context);
  assert.deepEqual(JSON.parse(saved().batch_json), sent);
  checkNotices(sent, body.requestId);
  assert.match(sent[1].text, /Sales Follow-Up/);
  assert.match(sent[1].html, /Paying in stages/);
  assert.ok(!("context" in first.json));
  const reordered = Object.fromEntries(Object.entries(context).reverse());
  assert.deepEqual(await post(plan, { ...body, context: reordered }), first);
  assert.equal((await post(plan, { ...body, context: { ...context, payments: false } })).status, 409);
  assert.equal(sent.length, 2);
});

test("legacy requests keep their original fields, even if a retry has unusable metadata", async t => {
  const { post, sent, saved } = harness(t);
  const body = { ...input(), tools: "", context: undefined };
  const first = await post(plan, body);
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(JSON.parse(saved().payload_json)), [
    "workflow", "tools", "frequency", "name", "email", "company", "website", "workflowType", "requestId", "submittedAt", "startedAt",
  ]);
  assert.deepEqual(await post(plan, { ...body, context: { offer: "constructor", utm_source: contact.email } }), first);
  assert.equal(sent.length, 2);
});

test("only the Sales Follow-Up plan requires software information", async t => {
  const { post, sent, saved } = harness(t);
  for (const tools of [undefined, "  ", null]) {
    const result = await post(plan, { ...input(), tools });
    assert.equal(result.status, 422);
    assert.ok(result.json.errors.tools);
  }
  assert.equal(saved(), undefined);
  assert.equal(sent.length, 0);
  const result = await post(plan, { ...input(), tools: "", context: { ...context, offer: "estimate-assistant" } });
  assert.equal(result.status, 200);
  assert.ok(!("demoAction" in JSON.parse(saved().payload_json).context));
  assert.match(sent[0].text, /Estimate Assistant/);
});

test("callback alerts include the reference and context, with no extra recipient or campaign in confirmation", async t => {
  const { post, sent } = harness(t);
  const result = await post(callback, { ...contact, workflows: "Follow up on a request", context });
  assert.equal(result.status, 200);
  assert.equal(sent.length, 2);
  checkNotices(sent, result.json.referenceId);
  assert.doesNotMatch(JSON.stringify(result.json), /revnu|call-scheduled|pilot-01/);
});

test("both intake routes discard unsupported metadata without dropping the user's request", async t => {
  const { post, sent, saved } = harness(t);
  const context = {
    offer: "field-report-assistant", demoAction: "estimate-won",
    utm_source: "private@example.test", utm_content: "Field notes with names",
    utm_medium: "cpc", payments: "yes", phone: "555-555-5555", extra: "<img src=x>",
  };
  assert.equal((await post(plan, { ...input(), context })).status, 200);
  assert.equal((await post(callback, { ...contact, workflows: "A report", context })).status, 200);
  assert.deepEqual(JSON.parse(saved().payload_json).context, { offer: "field-report-assistant", utm_medium: "cpc" });
  assert.equal(sent.length, 4);
  for (const notice of [sent[0], sent[2]]) {
    assert.match(notice.text, /Field Report Assistant/);
    assert.match(notice.text, /Medium: cpc/);
  }
  assert.doesNotMatch(JSON.stringify(sent), /estimate-won|private@example|Field notes with names|555-555|img src=x|Payment question/);
});

test("public metadata ignores unsupported keys, unsafe labels and inappropriate demo actions", () => {
  for (const bad of [null, [{}], true, "revnu", 9, { offer: "__proto__", payments: "yes" },
    { utm_medium: ["email"], utm_source: contact.email, utm_content: "a".repeat(101), utm_campaign: "555-555-5555" },
    { utm_source: "<script>", utm_medium: "test\nBcc: test", utm_campaign: crypto.randomUUID(), utm_content: "https://example.test" },
    { demoAction: "call-logged", name: contact.name, email: contact.email, phone: "5555555555", utm_term: "discard" },
  ]) assert.equal(normalizeIntakeContext(bad), undefined);
  for (const [offer, actions] of Object.entries({
    "sales-follow-up": ["call-logged", "call-scheduled", "estimate-won", "estimate-lost"],
    "estimate-assistant": ["quote-revised", "quote-approved"],
    "field-report-assistant": ["photo-added", "report-drafted"],
    "private-ai-workspace": [], "managed-automation": [],
  })) {
    for (const demoAction of actions) {
      assert.deepEqual(normalizeIntakeContext({ offer, demoAction }), { offer, demoAction });
    }
    assert.deepEqual(normalizeIntakeContext({ offer, demoAction: "other", payments: false }), { offer, payments: false });
  }
});
