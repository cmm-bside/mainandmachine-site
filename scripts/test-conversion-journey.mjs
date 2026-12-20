import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { normalizeIntakeContext } from '../emails/intake-context.js';

const script = readFileSync(new URL('../js/analytics.js', import.meta.url), 'utf8');

// Evaluate the actual static bundle with a new page on each visit and a shared
// tab store. No network, tracking scripts, or third-party browser dependency.
function visit(tab, route, destinations = []) {
  const location = new URL(route, 'https://preview.example');
  const links = destinations.map(href => ({ href, getAttribute: () => href }));
  const window = {};
  vm.runInNewContext(script, {
    location, window, URL, URLSearchParams,
    sessionStorage: { getItem: key => tab.get(key), setItem: (key, value) => tab.set(key, value) },
    document: { getElementById: () => null, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => links },
  });
  return {
    read: () => ({ ...window.mmIntakeContext() }),
    links: links.map(link => new URL(link.href, location)),
  };
}

test('an earlier campaign keeps its own fields when another tagged link opens in the tab', () => {
  const tab = new Map();
  visit(tab, '/services/?utm_source=revnu&utm_medium=email&utm_content=test%40example.com');
  const page = visit(tab, '/plan/?offer=estimate-assistant&utm_source=ads&utm_campaign=unrelated');
  assert.deepEqual(page.read(), { utm_source: 'revnu', utm_medium: 'email', offer: 'estimate-assistant' });
  assert.deepEqual(visit(tab, '/plan/').read(), { utm_source: 'revnu', utm_medium: 'email' });
});

test('payments and the last valid sample action follow only the selected service', () => {
  const key = 'mm:demo:v1:sales-follow-up';
  const tab = new Map([[key, 'estimate-won'], ['mm:demo:v1:estimate-assistant', 'quote-revised']]);
  const page = visit(tab, '/plan/?offer=payments&service=sales-follow-up', ['/book/', '/book/?offer=estimate-assistant']);
  const sales = { offer: 'sales-follow-up', payments: true };
  assert.deepEqual(page.read(), { ...sales, demoAction: 'estimate-won' });
  assert.deepEqual(normalizeIntakeContext(page.read()), page.read());
  assert.deepEqual(Object.fromEntries(page.links[0].searchParams), { offer: 'payments', service: 'sales-follow-up' });
  assert.equal(page.links[1].search, '?offer=estimate-assistant');
  tab.set(key, 'call-logged');
  assert.equal(page.read().demoAction, 'call-logged');
  tab.delete(key);
  assert.deepEqual(page.read(), sales);
  tab.set(key, 'quote-revised');
  assert.deepEqual(page.read(), sales);
  assert.deepEqual(visit(tab, '/book/?offer=estimate-assistant').read(), { offer: 'estimate-assistant', demoAction: 'quote-revised' });
});

test('blocked storage keeps the current route usable and invalid identifiers are ignored', () => {
  const invalid = '/plan/?offer=constructor&utm_source=555-555-5555&utm_content=abc1234567890&utm_campaign=ffffffff-ffff-ffff-ffff-ffffffffffff';
  assert.deepEqual(visit(new Map(), invalid).read(), {});
  const safe = visit(null, '/plan/?offer=field-report-assistant&utm_medium=email&demoAction=photo-added');
  assert.deepEqual(safe.read(), { offer: 'field-report-assistant', utm_medium: 'email' });
});

test('a printable example keeps the service through both next steps and never passes the action in a URL', () => {
  const tab = new Map([['mm:demo:v1:estimate-assistant', 'quote-approved']]);
  const example = visit(tab, '/plan/sample/?offer=estimate-assistant&utm_source=partner', ['/plan/', '/book/']);
  for (const link of example.links) {
    assert.deepEqual(Object.fromEntries(link.searchParams), { offer: 'estimate-assistant', utm_source: 'partner' });
    assert.deepEqual(visit(tab, link).read(), { offer: 'estimate-assistant', utm_source: 'partner', demoAction: 'quote-approved' });
  }
});

test('call list records the last edit regardless of the job being viewed, across undo, reload and reset', () => {
  const tab = new Map();
  const demo = readFileSync(new URL('../js/workflow-demos.js', import.meta.url), 'utf8');
  const action = () => visit(tab, '/plan/?offer=sales-follow-up').read().demoAction;
  function load() {
    let handler;
    const sheet = {
      dataset: { demo: 'sales-follow-up' }, setAttribute() {},
      querySelectorAll: () => [], querySelector: selector => selector.includes('data-do') ? null : {},
      addEventListener: (_, fn) => { handler = fn; },
    };
    vm.runInNewContext(demo, {
      window: { addEventListener() {} }, location: { hash: '#sales-follow-up' },
      document: { querySelector: () => null, querySelectorAll: selector => selector === '[data-demo]' ? [sheet] : [] },
      sessionStorage: { getItem: key => tab.get(key), setItem: (k,v) => tab.set(k,v), removeItem: k => tab.delete(k) },
    });
    return task => handler({ target: { closest: () => ({ dataset: { do: task } }) } });
  }
  const click = load();
  assert.equal(action(), undefined);
  click('mark');
  assert.equal(action(), 'call-logged');
  click('wednesday');
  click('job-1');
  assert.equal(action(), 'call-scheduled');
  click('mark');
  click('lost');
  click('job-0');
  assert.equal(action(), 'estimate-lost');
  const afterReload = load();
  afterReload('job-1');
  assert.equal(action(), 'estimate-lost');
  afterReload('undo');
  assert.equal(action(), 'call-scheduled');
  afterReload('reset');
  assert.equal(action(), undefined);
});
