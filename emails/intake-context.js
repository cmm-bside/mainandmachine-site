// Public, optional form context only. Keep the key order stable because the
// workflow intake compares the serialized, normalized payload across retries.
const offers = {
  "sales-follow-up": "Sales Follow-Up",
  "estimate-assistant": "Estimate Assistant",
  "field-report-assistant": "Field Report Assistant",
  "private-ai-workspace": "Private AI Workspace",
  "managed-automation": "Managed Automation",
};
const actions = {
  "sales-follow-up": ["call-logged", "call-scheduled", "estimate-won", "estimate-lost"],
  "estimate-assistant": ["quote-revised", "quote-approved"],
  "field-report-assistant": ["photo-added", "report-drafted"],
};
const tags = {
  utm_source: "Source",
  utm_medium: "Medium",
  utm_campaign: "Campaign",
  utm_content: "Campaign content",
};

function publicTag(value) {
  // Match js/analytics.js. Campaigns use public labels only. Exclude URL and
  // email syntax, numeric identifiers, phone-like strings and UUIDs.
  return typeof value === "string" && /^[a-z0-9._~-]{1,100}$/i.test(value)
    && /[a-z]/i.test(value) && !/(?:\d[._~-]*){10}/.test(value)
    && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export function normalizeIntakeContext(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const context = {};
  for (const key of Object.keys(tags)) {
    if (publicTag(raw[key])) context[key] = raw[key];
  }
  if (typeof raw.offer === "string" && Object.hasOwn(offers, raw.offer)) {
    context.offer = raw.offer;
    if (raw.offer === "sales-follow-up" && raw.intent === "setup") context.intent = "setup";
    if (actions[raw.offer]?.includes(raw.demoAction)) context.demoAction = raw.demoAction;
  }
  if (typeof raw.payments === "boolean") context.payments = raw.payments;
  // Omit empty context entirely so pre-deployment retries retain the same hash.
  return Object.keys(context).length ? context : undefined;
}

export function intakeContextRows(raw, internal = false) {
  const context = normalizeIntakeContext(raw);
  if (!context) return [];
  const rows = [];
  if (context.offer) rows.push(["Service", offers[context.offer]]);
  if (context.intent === "setup") rows.push(["Setup question", "Will Sales Follow-Up work with my software? No purchase required."]);
  if (context.payments) rows.push(["Payment question", "Paying in stages"]);
  else if (internal && context.payments === false) rows.push(["Payment question", "No"]);
  if (internal) {
    if (context.demoAction) rows.push(["Fictional demo action", context.demoAction]);
    for (const [key, label] of Object.entries(tags)) {
      if (context[key]) rows.push([label, context[key]]);
    }
  }
  return rows;
}
