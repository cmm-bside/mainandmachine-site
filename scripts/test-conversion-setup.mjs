// Local only. No browser, network, mail delivery, disk database or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { normalizeIntakeContext } from '../emails/intake-context.js';
import { onRequest as plan } from '../functions/api/workflow-plan.js';
import { onRequestPost as book } from '../functions/api/book-assessment.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const analytics = read('js/analytics.js');
const setup = { offer: 'sales-follow-up', intent: 'setup' };
function visit(route, links = [], tab = new Map()) {
  const location = new URL(route, 'https://example.test');
  const events = [], handlers = [];
  const window = { plausible: (name, opts) => events.push({ name, ...opts.props }) };
  const anchors = links.map(href => ({
    href, getAttribute(key) { return key === 'href' ? this.href : location.pathname === '/pricing/' ? 'pricing-payments' : 'hero'; },
    closest(key) { return key === 'a[href]' ? this : null; },
  }));
  vm.runInNewContext(analytics, {
    window, location, URL, URLSearchParams,
    sessionStorage: { getItem: k => tab.get(k), setItem: (k, v) => tab.set(k, v) },
    document: {
      getElementById: () => null, querySelectorAll: () => anchors, removeEventListener() {},
      addEventListener(name, fn) { if (name === 'click') handlers.push(fn); },
    },
  });
  const click = target => handlers.forEach(fn => fn({ target }));
  return {
    events, context: { ...window.mmIntakeContext() }, props: ctx => window.mmFunnelProps({}, ctx),
    href: i => new URL(anchors[i].href, location),
    follow: i => click(anchors[i]),
    demo: key => click({ closest: s => s.startsWith('[data-demo="sales-follow-up"]') ? { getAttribute: () => key } : null }),
  };
}

test('setup follows the chosen sales service through payments, sample and booking without sticking to the tab', () => {
  const tab = new Map();
  const page = visit('/plan/?offer=payments&service=sales-follow-up&intent=setup&utm_source=revnu',
    ['/book/', '/plan/sample/', '/book/?offer=estimate-assistant', '/plan/?offer=sales-follow-up'], tab);
  const expected = { ...setup, payments: true, utm_source: 'revnu' };
  assert.deepEqual(page.context, expected);
  for (const i of [0, 1]) assert.deepEqual(visit(page.href(i), [], tab).context, expected);
  for (const i of [2, 3]) assert.equal(page.href(i).searchParams.has('intent'), false);
  assert.deepEqual(visit('/book/', [], tab).context, { utm_source: 'revnu' });
  const pricing = visit('/pricing/?offer=sales-follow-up&intent=setup#payments', ['/book/?offer=payments'], tab);
  assert.deepEqual(visit(pricing.href(0), [], tab).context, expected);
  for (const query of ['offer=estimate-assistant&intent=setup', 'intent=setup', 'offer=payments&intent=setup',
    'offer=payments&service=constructor&intent=setup', 'offer=sales-follow-up&intent=buy']) {
    const ctx = visit('/plan/?' + query).context;
    assert.equal(ctx.intent, undefined);
    assert.equal(normalizeIntakeContext({ ...ctx, intent: query.endsWith('buy') ? 'buy' : 'setup' })?.intent, undefined);
  }
  assert.deepEqual(normalizeIntakeContext({ ...setup, intent: ['setup'] }), { offer: setup.offer });
});

test('sales events use fixed categories, retain frozen attribution and never include form answers or campaign text', () => {
  const p = visit('/sales-follow-up/?utm_source=revnu&utm_medium=email&utm_content=PRIVATE',
    ['/plan/?offer=sales-follow-up', '/plan/?offer=sales-follow-up&intent=setup', '/book/?offer=sales-follow-up', '/sales-follow-up/',
      '/sales-follow-up/callback-check.xlsx', 'https://outside.test/sales-follow-up/callback-check.xlsx', '/sales-follow-up/other.xlsx']);
  for (const key of ['mark', 'mark', 'job-1', 'wednesday', 'friday', 'undo', 'reset', 'PRIVATE', 'constructor']) p.demo(key);
  for (const i of [0, 1, 2, 3, 4, 5, 6]) p.follow(i);
  assert.equal(p.href(4).search, '');
  const base = { page: '/sales-follow-up/', lead_source: 'revnu' };
  const link = { ...base, location: 'hero', offer: setup.offer };
  assert.deepEqual(p.events, [
    { ...base, name: 'sales_demo_action', action: 'call-logged' },
    { ...base, name: 'sales_demo_action', action: 'call-scheduled' },
    { ...link, name: 'cta_plan_click', intent: 'plan' },
    { ...link, name: 'cta_plan_click', intent: 'setup' },
    { ...link, name: 'cta_book_click', intent: 'assessment' },
    { ...base, name: 'sales_follow_up_click', location: 'hero' },
    { ...base, name: 'callback_sheet_download', location: 'hero' },
  ]);
  const retry = visit('/plan/?offer=sales-follow-up&utm_medium=email');
  for (const [tags, expected] of [[{}, 'untagged'], [{ utm_source: 'PRIVATE' }, 'other'], [{ utm_source: 'partner' }, 'partner'],
    [{ utm_source: 'Revnu' }, 'revnu'], [{ utm_medium: 'cpc' }, 'paid'], [{ utm_medium: 'email' }, 'email']]) {
    assert.deepEqual({ ...retry.props({ ...setup, ...tags, workflow: 'PRIVATE', email: 'PRIVATE', requestId: 'PRIVATE' }) },
      { ...setup, lead_source: expected });
  }
  assert.deepEqual({ ...retry.props({}) }, {});
});

test('setup check is durable, survives retries, reaches both pairs of notices and never becomes an order', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const file of ['0001_workflow_intake.sql', '0002_workflow_intake_recovery_alert.sql']) db.exec(read('db/migrations/' + file));
  const env = { RESEND_API_KEY: 'mock', LEAD_NOTIFY_TO: 'advisor@example.test', WORKFLOW_INTAKE: {
    prepare(sql) {
      const statement = db.prepare(sql);
      return { bind: (...args) => ({
        first: () => statement.get(...args) || null, run: () => ({ meta: { changes: statement.run(...args).changes } }),
      }) };
    },
  } };
  const mail = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.match(url, /^https:\/\/api\.resend\.com\/emails(?:\/batch)?$/);
    mail.push(...[JSON.parse(body)].flat());
    return Response.json(url.endsWith('/batch') ? { data: [{ id: 'team' }, { id: 'owner' }] } : { id: 'mock' });
  });
  const context = { ...setup, payments: true, utm_source: 'revnu', demoAction: 'call-logged' };
  const contact = { name: 'Example Owner', email: 'visitor@example.test', company: 'Sample Workshop', context };
  const request = { ...contact, requestId: crypto.randomUUID(), submittedAt: new Date().toISOString(), startedAt: Date.now() - 60000,
    workflow: 'Some open estimates have no follow-up date.', workflowType: 'other', tools: 'Not sure' };
  const post = (fn, data) => fn({ env, request: new Request('https://example.test/', {
    method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'application/json' }, body: JSON.stringify(data),
  }) });
  const receipt = await (await post(plan, request)).json();
  assert.equal(receipt.storageStatus, 'saved');
  assert.deepEqual(JSON.parse(db.prepare('SELECT payload_json FROM workflow_intakes').get().payload_json).context, context);
  assert.deepEqual(await (await post(plan, request)).json(), receipt);
  assert.equal((await post(plan, { ...request, context: { ...context, intent: 'buy' } })).status, 409);
  const answer = await (await post(book, { ...contact, workflows: request.workflow })).json();
  assert.equal(answer.ok, true);
  assert.equal(mail.length, 4);
  for (const [i, reference] of [[0, receipt.requestId], [2, answer.referenceId]]) {
    for (const format of ['html', 'text']) {
      assert.ok(mail[i][format].includes(reference));
      assert.match(mail[i][format], /Will Sales Follow-Up work with my software/);
      assert.match(mail[i][format], /Paying in stages/);
      assert.match(mail[i+1][format], /Sales Follow-Up/);
      assert.match(mail[i+1][format], /No purchase required|no obligation to buy/);
      assert.doesNotMatch(mail[i+1][format], /revnu|call-logged/);
    }
  }
});
