/* Public website intake. Independent of the internal Foundry application.
 * Contact/workflow details stay out of URLs and analytics. This tab keeps a
 * retry copy until the server confirms that the request has been accepted.
 */
(function () {
  'use strict';
  var RECEIPT = 'mm:workflow-plan:receipt';
  var PENDING = 'mm:workflow-plan:pending';
  var CONTEXT = 'mm:workflow-plan:booking';
  var topics = {
    'sales-follow-up': {
      name: 'Sales Follow-Up', title: 'How do you track ', accent: 'the next call?',
      purpose: 'Tell us how you handle open estimates. Within 24 hours, we’ll email you a way to spot overdue follow-ups with the tools you already use.',
      question: 'When a customer asks for an estimate, how does your team decide who calls back and when?',
      hint: '“The estimator promises a call on Friday. If he’s out on Friday, nobody in the office knows about it.”',
      back: 'Back to the sample call list'
    },
    'estimate-assistant': {
      name: 'Estimate Assistant', title: 'What changed on ', accent: 'the last quote?',
      purpose: 'We’ll email you a practical way to check a revised estimate before it goes back to the customer. Expect it within 24 hours.',
      question: 'How did the estimator learn about the change and revise the price?',
      hint: '“The customer added two rooms by phone. Our estimator had already measured the job and sent the first quote.”',
      back: 'Back to the sample estimate'
    },
    'field-report-assistant': {
      name: 'Field Report Assistant', title: 'What’s missing from ', accent: 'the report?',
      purpose: 'Tell us what holds up a report. Within 24 hours, we’ll email you a check your team can try before leaving the job site.',
      question: 'How do photos and notes get to the person who reviews the report?',
      hint: '“Our reviewer needed a photo of the entrance. The inspector was already on the way to the next job.”',
      back: 'Back to the sample field report'
    }
  };
  var actionNotes = {
    'call-logged': 'You logged a call in the example.',
    'call-scheduled': 'You scheduled a follow-up in the example.',
    'estimate-won': 'You marked a sample estimate as won.',
    'estimate-lost': 'You marked a sample estimate as lost.',
    'quote-revised': 'You changed the room count on the sample estimate.',
    'quote-approved': 'You approved the sample estimate.',
    'photo-added': 'You added the missing photo in the example.',
    'report-drafted': 'You prepared a draft of the sample report.'
  };
  // The invented job name is only for the on-screen recap. Pin it to the
  // request at first submit, so a retry cannot pull in later demo changes.
  var EXAMPLE = 'mm:example-receipt';
  var jobs = ['Oak Street', 'Lake Avenue', 'Pine Court'];
  function exampleNote(context, job) {
    if (!context || !Object.prototype.hasOwnProperty.call(actionNotes, context.demoAction)) return '';
    if (context.offer === 'sales-follow-up' && Number.isInteger(job) && jobs[job]) {
      var detail = {'call-logged':'call logged', 'call-scheduled':'follow-up scheduled',
        'estimate-won':'estimate closed as won', 'estimate-lost':'estimate closed as lost'}[context.demoAction];
      if (detail) return 'Sample call list · ' + jobs[job] + ' · ' + detail + '.';
    }
    return actionNotes[context.demoAction];
  }
  function exampleJob() {
    var demo = read('mm:examples:v1');
    var last = demo && Array.isArray(demo.history) && demo.history[demo.history.length - 1];
    return last && last.job;
  }
  function hasTopic(key) { return Object.prototype.hasOwnProperty.call(topics, key); }
  function setBookingTopic(link, offer, payments) {
    if (!link) return;
    var url = new URL(link.href, location.href);
    url.searchParams.delete('offer');
    url.searchParams.delete('service');
    if (payments) url.searchParams.set('offer', 'payments');
    if (hasTopic(offer) || ['private-ai-workspace', 'managed-automation'].includes(offer)) {
      url.searchParams.set(payments ? 'service' : 'offer', offer);
    }
    link.href = url.href;
  }
  function intakeContext() {
    if (typeof window.mmIntakeContext === 'function') return window.mmIntakeContext();
    // Keep required fields working if an extension blocks the analytics file.
    var params = new URLSearchParams(location.search);
    var payments = (params.get('offer') || '').trim().toLowerCase() === 'payments';
    var key = (params.get(payments ? 'service' : 'offer') || '').trim().toLowerCase();
    var result = payments ? {payments:true} : {};
    if (hasTopic(key) || ['private-ai-workspace', 'managed-automation'].includes(key)) result.offer = key;
    return result;
  }
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  function read(key) { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (_) { return null; } }
  function save(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* memory still allows a safe retry */ } }
  function remove(key) { try { sessionStorage.removeItem(key); } catch (_) {} }
  function track(name, props) { try { if (typeof window.plausible === 'function') window.plausible(name, { props: props || {page: location.pathname} }); } catch (_) { /* analytics must never change submission state */ } }
  function issue(reason) { track('workflow_plan_submit_issue', {page: location.pathname, reason: reason}); }
  function emailNotice(emailStatus) {
    return emailStatus === 'pending' ? 'Your request is saved. The acknowledgment email is delayed; you do not need to submit again.' : 'We’ve queued an acknowledgment email with your request summary.';
  }
  var receipt = read(RECEIPT);
  if (document.getElementById('plan-receipt')) {
    if (receipt && UUID.test(receipt.requestId || '') && Number.isFinite(Date.parse(receipt.deadlineAt))) {
      document.getElementById('plan-status-title').textContent = 'Your request is received.';
      document.getElementById('plan-receipt').hidden = false;
      document.getElementById('plan-no-receipt').hidden = true;
      document.getElementById('plan-deadline').textContent = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' }).format(new Date(receipt.deadlineAt));
      document.getElementById('plan-reference').textContent = receipt.requestId;
      var emailStatus = document.getElementById('plan-email-status');
      if (emailStatus) emailStatus.textContent = emailNotice(receipt.emailStatus);
      var saved = read(CONTEXT);
      var book = document.getElementById('plan-book');
      if (book && saved && saved.requestId === receipt.requestId && saved.context) {
        setBookingTopic(book, saved.context.offer, saved.context.payments === true);
        setBookingTopic(document.querySelector('[data-cta="plan-header-book"]'), saved.context.offer, saved.context.payments === true);
        var recap = document.getElementById('plan-recap');
        var example = read(EXAMPLE);
        var note = exampleNote(saved.context, example && example.requestId === receipt.requestId ? example.job : null);
        if (recap && note) { recap.textContent = note; recap.hidden = false; }
      }
    }
    return;
  }
  var form = document.getElementById('workflowPlanForm');
  if (!form) return;
  var startedAt = Date.now(), step = 1, sending = false, began = false, detailsReached = false, completed = false, frozen = null, retryAt = 0, timer;
  var status = document.getElementById('plan-status');
  var contact = document.getElementById('plan-error-contact');
  var submit = document.getElementById('plan-submit');
  var back = document.getElementById('plan-back');
  var next = document.getElementById('plan-next');
  var fields = ['workflow','tools','name','email','company'];
  var choice = intakeContext();
  var sales = choice.offer === 'sales-follow-up';
  var pay = document.getElementById('plan-payments');
  var topic = hasTopic(choice.offer) ? topics[choice.offer] : null;
  function updateExample() {
    var context = intakeContext();
    var note = document.getElementById('plan-action');
    note.textContent = exampleNote(context, exampleJob());
    note.hidden = !note.textContent;
  }
  if (topic) {
    document.getElementById('plan-topic').textContent = 'Free plan · ' + topic.name;
    var heading = document.getElementById('plan-title');
    var emphasis = document.createElement('span');
    emphasis.className = 'accent-tx';
    emphasis.textContent = topic.accent;
    heading.textContent = topic.title;
    heading.appendChild(emphasis);
    document.getElementById('plan-purpose').textContent = topic.purpose;
    document.getElementById('workflow-label').textContent = topic.question;
    document.getElementById('workflow-hint').textContent = topic.hint;
    document.getElementById('plan-example').hidden = false;
    var returnLink = document.getElementById('plan-return');
    returnLink.href = '/services/#' + choice.offer;
    returnLink.textContent = '← ' + topic.back;
    updateExample();
    window.addEventListener('pageshow', updateExample);
  }
  if (sales) {
    var tools = document.getElementById('tools');
    document.getElementById('plan-context').replaceWith(tools.parentElement);
    tools.required = true;
    document.getElementById('tools-label').textContent = 'Where do you keep open estimates?';
    document.getElementById('tools-hint').textContent = 'Name the software or tell us if you use email, a spreadsheet, paper or several places. “Not sure” is fine.';
  }
  if (choice.offer || choice.payments) {
    document.getElementById('plan-payment').hidden = false;
    pay.checked = !!choice.payments;
    var updateBooking = function () {
      setBookingTopic(document.querySelector('[data-cta="plan-header-book"]'), choice.offer, pay.checked);
    };
    updateBooking();
    pay.addEventListener('change', updateBooking);
    window.addEventListener('pageshow', updateBooking);
  }
  function begin() { if (!began) { began = true; track('workflow_plan_started'); } }
  function value(id) { var el = document.getElementById(id); return el && typeof el.value === 'string' ? el.value.trim() : ''; }
  function expandContext() { var details = document.getElementById('plan-context'); if (details) details.open = true; }
  function notice(message, focus) { status.textContent = message; status.hidden = false; if (focus) status.focus(); }
  function fieldError(id, message) {
    var el = document.getElementById(id), error = document.getElementById(id + '-error');
    if (!el) return;
    if (message) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    if (error) { error.textContent = message || ''; error.hidden = !message; }
  }
  function go(to, focus) {
    step = to;
    document.getElementById('plan-step-1').hidden = to !== 1;
    document.getElementById('plan-step-2').hidden = to !== 2;
    document.getElementById('plan-progress-1').removeAttribute('aria-current');
    document.getElementById('plan-progress-2').removeAttribute('aria-current');
    document.getElementById('plan-progress-' + to).setAttribute('aria-current', 'step');
    document.getElementById('plan-summary-text').textContent = value('workflow');
    var summary = document.getElementById('plan-summary-tools');
    summary.textContent = value('tools');
    summary.hidden = !summary.textContent;
    if (focus) document.getElementById('plan-step-title-' + to).focus();
  }
  function errorsFor(part) {
    var errors = {};
    if (part === 1 || part === 'all') {
      if (value('workflow').length < 20) errors.workflow = 'Add a little more detail (at least 20 characters) so we can give you a useful recommendation.';
      if (value('workflow').length > 4000) errors.workflow = 'Keep your description under 4,000 characters.';
      if (value('tools').length > 600) errors.tools = 'Keep your tools list under 600 characters.';
      if (sales && !value('tools')) errors.tools = 'Tell us where you keep estimates, or enter “Not sure”.';
    }
    if (part === 2 || part === 'all') {
      if (value('name').length < 2) errors.name = 'Please enter your name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value('email'))) errors.email = 'Enter a valid email so we can send your plan.';
      if (value('company').length < 2) errors.company = 'Please enter your business name.';
    }
    return errors;
  }
  function showErrors(errors) {
    fields.forEach(function (id) { fieldError(id, errors[id]); });
    var first = Object.keys(errors).find(function (id) { return fields.includes(id) && document.getElementById(id); });
    if (!first) return false;
    go(['workflow','tools'].includes(first) ? 1 : 2, false);
    if (first === 'tools') expandContext();
    document.getElementById(first).focus();
    return true;
  }
  function lock(locked) {
    form.querySelectorAll('input,textarea,select').forEach(function (el) { el.disabled = locked; });
    back.disabled = locked; next.disabled = locked;
  }
  function restore(payload) {
    fields.forEach(function (id) { var el = document.getElementById(id); if (el) el.value = typeof payload[id] === 'string' ? payload[id] : ''; });
    if (value('tools')) expandContext();
    // Keep the stored object intact: older requests can contain fields that no
    // longer have inputs. Reconstructing it would break provider idempotency.
    frozen = Object.freeze(payload); lock(true); go(2, false);
    submit.textContent = 'Retry the same request →';
    notice('A previous send has not been confirmed in this tab. Your details are saved. Retry this same request to check its status without creating a duplicate.', false);
  }
  var pending = read(PENDING);
  if (pending && UUID.test(pending.requestId || '') && Date.now() - Date.parse(pending.submittedAt) < 23 * 3600000) restore(pending);
  else if (pending) {
    // Preserve the only browser copy after the automatic-retry window closes.
    // A prior attempt may already have been accepted, so do not invent a new ID.
    restore(pending); submit.disabled = true; submit.textContent = 'Please contact us';
    notice('An earlier request can no longer be retried automatically. Your details are preserved in the form. Check your acknowledgment email or contact us with reference ' + String(pending.requestId || '').slice(0, 36) + ' so we can recover its status.', false); contact.hidden = false;
  }
  form.addEventListener('input', function (event) {
    if (fields.includes(event.target.id)) begin();
    if (event.target.id) fieldError(event.target.id, '');
  });
  next.addEventListener('click', function () {
    if (frozen || completed) return;
    begin();
    if (!showErrors(errorsFor(1))) {
      go(2, true);
      if (!detailsReached) { detailsReached = true; track('workflow_plan_details'); }
    } else { issue('validation'); }
  });
  back.addEventListener('click', function () { if (!frozen) go(1, true); });
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (sending || completed || submit.disabled || Date.now() < retryAt) return;
    if (step === 1) { next.click(); return; }
    if (!frozen && showErrors(errorsFor('all'))) { issue('validation'); return; }
    var attempt = frozen ? 'retry' : 'initial';
    if (!frozen) {
      var payload = { requestId: crypto.randomUUID(), submittedAt: new Date().toISOString(), startedAt: startedAt, workflowType: 'other', frequency: '', website: '' };
      fields.forEach(function (id) { payload[id] = value(id); });
      var context = intakeContext();
      if ((choice.offer || choice.payments) && pay.checked) context.payments = true;
      else delete context.payments;
      if (Object.keys(context).length) payload.context = context;
      frozen = Object.freeze(payload); save(PENDING, frozen);
      if (context.offer === 'sales-follow-up' && context.demoAction) {
        save(EXAMPLE, {requestId:frozen.requestId, job:exampleJob()});
      }
    }
    if (Date.now() - Date.parse(frozen.submittedAt) >= 23 * 3600000) {
      issue('expired');
      notice('This request can no longer be retried safely. Please contact us with reference ' + frozen.requestId + ' before sending another request.', true); contact.hidden = false; submit.disabled = true; return;
    }
    sending = true; lock(true); submit.disabled = true; submit.textContent = 'Sending your workflow…';
    contact.hidden = true; notice('Sending your request. Please keep this page open.', false);
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 20000);
    var retryMessage = 'We couldn’t confirm the send. Your original request is still here. Retry the same request; you won’t need to re-enter your details.';
    try {
      track('workflow_plan_submit_attempt', {page: location.pathname, attempt: attempt});
      var response = await fetch('/api/workflow-plan', {method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, body:JSON.stringify(frozen), signal:controller.signal});
      var data; try { data = await response.json(); } catch (_) { throw new Error('unconfirmed'); }
      // A saved intake is confirmed even when its email is waiting for retry.
      // Keep old queued receipts compatible during deployment/cache turnover.
      var savedReceipt = data && data.accepted === true && data.storageStatus === 'saved' && ['queued', 'pending'].includes(data.emailStatus);
      var legacyReceipt = data && data.accepted === undefined && data.storageStatus === undefined && data.emailStatus === 'queued';
      if (response.ok && data && data.ok === true && data.requestId === frozen.requestId && Number.isFinite(Date.parse(data.deadlineAt)) && (savedReceipt || legacyReceipt)) {
        completed = true;
        var confirmed = {requestId:data.requestId,deadlineAt:data.deadlineAt,emailStatus:data.emailStatus};
        save(RECEIPT, confirmed);
        save(CONTEXT, {workflow:frozen.workflow,tools:frozen.tools,context:frozen.context,requestId:frozen.requestId,at:Date.now()});
        remove(PENDING);
        track('workflow_plan_submitted');
        try { window.uetq = window.uetq || []; window.uetq.push('event','submit_lead_form',{event_category:'lead',event_label:'workflow_plan'}); } catch (_) { /* conversion tracking is optional */ }
        if (read(RECEIPT)?.requestId === data.requestId) {
          try { window.location.assign('/plan/thanks/'); return; } catch (_) { /* show the confirmed receipt here instead */ }
        }
        // Storage or navigation restrictions never turn an accepted receipt
        // into an uncertain-send message, or permit a second conversion.
        notice('Your request is confirmed. Your plan is due within 24 hours. Reference: ' + data.requestId + '. ' + emailNotice(data.emailStatus) + ' You can book an optional call using the link above.', true);
        submit.textContent = 'Request received'; return;
      }
      if (response.status === 422 && data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors) && Object.keys(data.errors).length) {
        var missingField = Object.keys(data.errors).find(function (id) { return !fields.includes(id) || !document.getElementById(id); });
        var metaError = missingField ? data.errors[missingField] : '';
        if (data.errors.submittedAt && /too old/i.test(data.errors.submittedAt)) {
          issue('expired');
          notice('This request is too old to retry safely. Please contact us with reference ' + frozen.requestId + ' before sending another.', true);
          contact.hidden = false; submit.textContent = 'Please contact us'; submit.disabled = true; return;
        }
        // A definitive validation rejection has not sent email. Keep the fields
        // editable, and explain non-field/device-clock failures explicitly.
        issue('validation');
        remove(PENDING); frozen = null; lock(false); var hasFieldErrors = showErrors(data.errors);
        if (data.errors.startedAt) startedAt = Date.now();
        notice(metaError ? metaError + ' Your details are still here; correct the issue before sending again.' : 'Please check the highlighted details and send again.', !!metaError && !hasFieldErrors);
        submit.textContent = 'Get my free plan →'; submit.disabled = false; return;
      }
      if (data.retryable === false || [403,409,413,415,422].includes(response.status)) {
        issue('rejected');
        var savedForReload = read(PENDING)?.requestId === frozen.requestId;
        var explanation = response.status === 403 ? (savedForReload ? 'This browser could not verify the submission. Reload this page and retry the saved request, or contact us' : 'This browser could not verify the submission. Keep this page open and contact us') :
          response.status === 409 ? 'This reference is already associated with different details. Please contact us' :
          'We couldn’t confirm this request. Please contact us';
        notice(explanation + ' with reference ' + frozen.requestId + '. Your details are still in the form.', true);
        contact.hidden = false; submit.textContent = 'Please contact us'; submit.disabled = true; return;
      }
      if (data.code === 'intake_storage_unavailable') retryMessage = 'We couldn’t save your request yet. Keep this page open and retry the same request; your details are still in the form.';
      var seconds = Number(response.headers.get('Retry-After')) || 0;
      retryAt = Date.now() + Math.min(Math.max(seconds, 0), 3600) * 1000;
      throw new Error('unconfirmed');
    } catch (_) {
      issue('unconfirmed');
      notice(retryMessage, true);
      contact.hidden = false;
      function retryButton() {
        var remaining = Math.ceil((retryAt - Date.now()) / 1000);
        submit.disabled = remaining > 0;
        submit.textContent = remaining > 0 ? 'Retry in ' + remaining + ' seconds' : 'Retry the same request →';
        if (remaining > 0) timer = setTimeout(retryButton, 1000);
      }
      clearTimeout(timer); retryButton();
    } finally { clearTimeout(timeout); sending = false; }
  });
})();
