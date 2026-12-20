import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const pageHtml = readFileSync(new URL('plan/index.html', root), 'utf8');

test('each preset can be submitted as it appears on the page without typing extra detail', () => {
  const choices = [...pageHtml.matchAll(/<input type="radio" name="sales-(problem|method)" value="([^"]+)"[^>]*>([^<]+)<\/label>/g)];
  assert.deepEqual(choices.filter(([, group]) => group === 'problem').map(([, , id]) => id),
    ['out', 'change', 'overdue', 'owner', 'waiting', 'other']);
  assert.deepEqual(choices.filter(([, group]) => group === 'method').map(([, , id]) => id),
    ['software', 'email', 'spreadsheet', 'paper', 'calendar', 'several', 'unsure', 'other']);
  for (const [markup, group, id, text] of choices) {
    assert.doesNotMatch(markup, /checked/);
    if (id !== 'other') assert.ok(text.trim().length >= (group === 'problem' ? 20 : 1), text);
  }
  assert.match(pageHtml, /<fieldset id="sales-options" disabled hidden>/);
});

// The deployment build doesn't install browsers. When Chromium or local Chrome
// is available, test the production DOM, scripts and form against fake receipts.
test('mobile sales intake uses only visitor choices, preserves intent and retries an unchanged request', async t => {
  const { chromium } = await import('playwright-core').catch(() => ({}));
  const executablePath = [chromium?.executablePath(), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
    .find(path => path && existsSync(path));
  if (!chromium || !executablePath) return t.skip('No local browser available');
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const origin = 'https://preview.test';
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const posts = [], errors = [];
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/workflow-plan' && request.method() === 'POST') {
      posts.push(request.postData());
      if (posts.length === 1) return route.fulfill({ status: 503, json: { retryable: true } });
      return route.fulfill({ json: {
        ok: true, requestId: request.postDataJSON().requestId, accepted: true, storageStatus: 'saved',
        emailStatus: 'queued', deadlineAt: new Date(Date.now() + 86400000).toISOString(),
      } });
    }
    if (request.method() !== 'GET' || !/^\/(?:sales-follow-up\/|plan\/(?:(?:sample|thanks)\/)?|styles\.css|js\/[\w-]+\.js|fonts\/[\w.-]+)$/.test(url.pathname)) return route.abort();
    const file = new URL('.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''), root);
    return existsSync(file) ? route.fulfill({ body: readFileSync(file), contentType: file.pathname.endsWith('.html') ? 'text/html' : file.pathname.endsWith('.css') ? 'text/css' : file.pathname.endsWith('.js') ? 'text/javascript' : 'font/woff2' }) : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  const sample = page.locator('[data-cta="sample-plan"].btn--primary');
  await page.goto(origin + '/sales-follow-up/');
  const reply = page.locator('[data-cta="calls-sample"]');
  assert.equal(new URL(await reply.evaluate(a => a.href)).search, '?offer=sales-follow-up&intent=setup');
  await reply.click();
  assert.equal(await sample.textContent(), 'Get my free software check →');
  assert.equal(await sample.locator('.arr').count(), 1);
  await sample.click();
  assert.equal(page.url(), origin + '/plan/?offer=sales-follow-up&intent=setup');
  assert.equal(await page.textContent('#plan-title'), 'Can your software track calls?');
  for (const query of ['', 'offer=sales-follow-up', 'offer=estimate-assistant&intent=setup',
    'offer=payments&service=sales-follow-up&intent=setup']) {
    await page.goto(origin + '/plan/sample/?' + query);
    assert.equal(await sample.textContent(), 'Get my free plan →');
  }
  const go = query => page.goto(origin + '/plan/' + query);
  const pick = (group, value) => page.check('input[name="sales-' + group + '"][value="' + value + '"]');
  const shown = id => page.locator('#' + id).isVisible();
  await go('?utm_source=revnu&offer=estimate-assistant');
  assert.equal(await shown('sales-options'), false);
  assert.equal(await page.locator('#tools').evaluate(el => el.required), false);
  await page.evaluate(() => sessionStorage.setItem('mm:demo:v1:sales-follow-up', 'call-scheduled'));
  await go('?offer=sales-follow-up&utm_campaign=later');
  assert.equal(await page.inputValue('#workflow'), '');
  assert.equal(await page.inputValue('#tools'), '');
  assert.equal(await shown('plan-action'), true);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.click('#plan-next');
  assert.equal(await shown('sales-problem-error'), true);
  assert.equal(await shown('sales-method-error'), true);
  await pick('problem', 'other');
  await pick('method', 'other');
  await page.fill('#sales-problem-other', 'Lost notes');
  await page.fill('#sales-method-other', 'Private system');
  await page.click('#plan-next');
  assert.match(await page.innerText('#plan-summary-text'), /Lost notes/);
  assert.equal(await page.innerText('#plan-summary-tools'), 'Private system');
  await page.click('#plan-back');
  await pick('problem', 'change');
  await pick('method', 'software');
  assert.equal(await page.locator('#sales-software').evaluate(el => el.required), false);
  await page.click('#plan-next');
  assert.equal(await page.innerText('#plan-summary-tools'), 'Jobber, Housecall Pro or similar');
  await page.click('#plan-back');
  await pick('method', 'several');
  await page.click('#sales-switch');
  assert.equal(new URL(page.url()).searchParams.get('intent'), 'setup');
  assert.equal(new URL(await page.locator('.plan-nav__call').getAttribute('href')).searchParams.get('intent'), 'setup');
  await page.click('#plan-next');
  assert.equal(await page.innerText('#plan-summary-text'), 'The quote has changed.');
  assert.equal(await page.innerText('#plan-summary-tools'), 'Several places');
  assert.match(await page.textContent('#plan-use'), /\$1,000 to start and \$1,000 after review and training/);
  assert.equal(await page.textContent('#plan-submit'), 'Get my free software check');
  await page.fill('#name', 'Sample Person');
  await page.fill('#company', 'Sample LLC');
  await page.fill('#email', 'sample@example.test');
  await page.click('#plan-submit');
  await page.getByText('Retry the same request', { exact: false }).first().waitFor();
  assert.equal(posts.length, 1);
  const sent = JSON.parse(posts[0]);
  assert.deepEqual(sent.context, { offer: 'sales-follow-up', intent: 'setup', utm_source: 'revnu', demoAction: 'call-scheduled' });
  assert.equal(sent.workflow, 'The quote has changed.');
  assert.equal(sent.tools, 'Several places');
  await page.evaluate(() => sessionStorage.removeItem('mm:demo:v1:sales-follow-up'));
  await go('?offer=estimate-assistant');
  await page.click('#plan-submit');
  await page.waitForURL(origin + '/plan/thanks/');
  assert.equal(posts.length, 2);
  assert.equal(posts[0], posts[1]);
  assert.equal(await page.textContent('#plan-receipt-type'), 'Free software check');
  assert.equal(await shown('plan-recap'), true);
  assert.equal(new URL(await page.locator('#plan-book').getAttribute('href')).searchParams.get('intent'), 'setup');
  for (const href of await page.locator('a').evaluateAll(links => links.map(link => link.href))) {
    assert.doesNotMatch(decodeURIComponent(href), /Private system|Lost notes|call-scheduled|sample@example\.test|Several places/);
  }
  assert.deepEqual(errors, []);
});
