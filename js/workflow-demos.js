// The examples use only fictional records. Session storage is optional.
// Only the offer and last completed action can enter the intake (js/analytics.js).
(() => {
'use strict';
const sales = 'sales-follow-up', estimate = 'estimate-assistant', field = 'field-report-assistant';
const files = 'client-files';
// The file example illustrates a custom build, without selecting a packaged offer.
let fileStep=0;
const examples = {
  [sales]: ['call', 'Sales follow-up', 'Try the call list'],
  [estimate]: ['calc', 'Estimates', 'Try a revision'],
  [field]: ['paper', 'Field reports', 'Try a field report'],
  [files]: ['folder','Client files','Check a client file']
};
const home = document.querySelector('[data-home-demo]');
const sheets = [...document.querySelectorAll('[data-demo]')];
const tabs = home?.querySelector('.wf-tabs');
const symbols = {
  right:'M4 12h16m-7-7 7 7-7 7', left:'M20 12H4m7-7-7 7 7 7', down:'M12 4v16m-7-7 7 7 7-7',
  check:'M4 12l5 5L20 6', plus:'M12 4v16M4 12h16', minus:'M4 12h16', reset:'M4 4v6h6m-6 0a8.5 8.5 0 1 1 .4 6',
  call:'M6 3h3l2 5-2.6 2.2a16 16 0 0 0 5.4 5.4L16 13l5 2v3q0 3-3 3A18 18 0 0 1 3 6q0-3 3-3Z',
  folder:'M2 6h8l2 2h10v12H2ZM2 6V4h7l2 2',
  paper:'M6 3h9l4 4v14H5V3Zm8 0v6h5M8 13h8M8 17h5',
  calc:'M5 2h14v20H5ZM8 6h8v3H8ZM9 13h.4m5 0h.5M9 17h.4m5 0h.5',
  photo:'M3 4h18v16H3ZM3 16l6-6 5 5 2-2 5 5M16 9a1 1 0 1 0 0-2 1 1 0 1 0 0 2'
};
const icon = (key, n=17) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${symbols[key]}"/></svg>`;
const price = x => '$' + x.toLocaleString('en-US');
const days = {wednesday:'Wednesday', thursday:'Thursday', friday:'Friday'};
const outcomes = {closejob:'Won', lost:'Lost'};
const calls = [
  ['Oak Street','Maya','Wed','Overdue','Maya promised a call on Friday. She’s out today, so you can cover it.'],
  ['Lake Avenue','Ben','Fri','10 AM','The customer added two rooms. Ben needs to check the revised estimate before calling back.'],
  ['Pine Court','Jo','Fri','2 PM','The customer asked how soon work could start. Jo needs to check the crew calendar before calling.']
];
const actions = {
  mark: 'call-logged', wednesday: 'call-scheduled', thursday: 'call-scheduled',
  friday: 'call-scheduled', closejob: 'estimate-won', lost: 'estimate-lost'
};
const blank = () => ({active:0, history:[], rooms:4, revised:false, reviewed:false, attached:false, draftReady:false});
const key = 'mm:examples:v1';
const demoKey = 'mm:demo:v1:';
function restore() {
  const clean = blank();
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (!saved) return clean;
    if (calls[saved.active] && Number.isInteger(saved.active)) clean.active = saved.active;
    if (Array.isArray(saved.history)) {
      for (const item of saved.history) {
        if (!item || !Number.isInteger(item.job) || !calls[item.job] ||
            typeof item.step !== 'string' || !Object.hasOwn(actions,item.step)) continue;
        if (!clean.history.some(x => x.job === item.job)) clean.history.push({job:item.job, step:item.step});
      }
    }
    if (Number.isInteger(saved.rooms) && saved.rooms>=1 && saved.rooms<=8) clean.rooms = saved.rooms;
    for (const name of ['reviewed','revised','attached','draftReady']) clean[name] = saved[name] === true;
  } catch { /* storage may be disabled */ }
  return clean;
}
let state = restore();
function remember(id) {
  const last = state.history.at(-1);
  const action = id===sales ? (last && actions[last.step])
    : id===estimate ? (state.reviewed ? 'quote-approved' : state.revised && 'quote-revised')
    : state.attached && (state.draftReady ? 'report-drafted' : 'photo-added');
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
    if (action) sessionStorage.setItem(demoKey+id, action);
    else sessionStorage.removeItem(demoKey+id);
  } catch { /* keep the demo functional without storage */ }
}
function stepFor(job) { return state.history.find(entry => entry.job===job)?.step; }
const pending = job => !stepFor(job) || stepFor(job)==='mark';
function change(id, task) {
  if (id===files) {
    if (task==='reset') fileStep=0;
    if (task==='request') fileStep=1;
    if (task==='receive') fileStep=2;
    return;
  }
  if (id===sales) {
    if (task==='reset') { state.active=0; state.history=[]; }
    else if (/^job-[012]$/.test(task)) state.active=Number(task.at(-1));
    else if (task==='another') state.active=Math.max(0,calls.findIndex((_,i) => pending(i)));
    else if (task==='undo' || Object.hasOwn(actions,task)) {
      // One entry per job, ordered by the last edit, independent of selection.
      state.history=state.history.filter(entry => entry.job!==state.active);
      if (task!=='undo') state.history.push({job:state.active, step:task});
    }
  } else if (id===estimate) {
    if (task==='reset') { state.rooms=4; state.reviewed=false; state.revised=false; }
    else if (task==='review') state.reviewed=!state.reviewed;
    else if (task==='more' || task==='less') {
      state.rooms=Math.min(8,Math.max(1,state.rooms+(task==='more'?1:-1)));
      state.revised=true;
      state.reviewed=false;
    }
  } else {
    if (task==='reset' || task==='photo') {
      state.attached=task==='photo' && !state.attached;
      state.draftReady=false;
    } else if (task==='draft' && state.attached) state.draftReady=!state.draftReady;
  }
  remember(id);
}

function callGauge(count){
 const angle=(count-1.5)*50;
 return `<svg class="callGauge" viewBox="0 0 98 62" aria-hidden="true">
 <path d="M6 51a43 43 0 1 1 86 0" stroke="#ded5c8" stroke-width="7" fill="none"/>
 <path d="M70.5 13.76A43 43 0 0 1 92 51" stroke="var(--accent)" stroke-width="7" fill="none"/>
 ${Array.from({length:19},(_,i)=>`<path d="M49 4v${i%3===0?10:4}" stroke="#31281c" transform="rotate(${10*i-90} 49 51)" stroke-width="${i%3===0?1.5:1}"/>`).join('')}
 <path d="M46 51L49 13L52 51Z" fill="var(--ink)" transform="rotate(${angle} 49 51)"/>
 <circle cx="49" cy="51" r="5" fill="var(--ink)"/><circle cx="49" cy="51" r="2" fill="var(--paper)"/>
 <path d="M4 57h19M75 57h19" stroke="var(--ink)"/></svg>`;
}
function fieldImage(closeup){
 const art=closeup?`<path fill="#e0d6c5" d="M0 0h34v70H0Z"/><path fill="#ada28e" d="M34 0h5v70h-5ZM72 0h6v70h-6Z"/>
 <path fill="#d3c8b5" d="M43 0v23l5 7-3 7-2 5v28h17V0"/><path d="M35 0v70M42 0v22l5 9-5 10v29M60 0v70M68 0v70M79 0v70M86 0v70M0 13h34M0 44h34M14 13v31M4 44v26M26 44v26" stroke="#5f5547" fill="none"/>
 <g stroke="#c6401e" stroke-width="1.75" fill="none"><path d="M73 13 57 23m3-7-3 7 8-1"/><ellipse cx="46" cy="31" rx="10" ry="13"/></g>`:`<g stroke="#8a7e6c" fill="none"><path d="M0 12h105M0 23h105M0 34h105M0 45h105M0 56h105M9 0v12m20-12v12m48-12v12m20-12v12M9 23v11m20-11v11m48-11v11m20-11v11M9 45v11m20-11v11m48-11v11m20-11v11M18 12v11m69-11v11M18 34v11m69-11v11"/><path d="M0 61h105" stroke="#1b1611"/></g>
 <path d="M31 61V7h43v54Z" fill="#b9ae99" stroke="#1b1611"/>
 <path d="M35 61V11h35v50Z" fill="#faf8f3" stroke="#1b1611"/>
 <path d="M39 15h27v19H39Z" fill="#d8d1c6" stroke="#615541"/><path d="M59 41h7M29 63h46" stroke="#1b1611" stroke-width="2"/><circle cx="32" cy="41" r="5" fill="none" stroke="#c6401e" stroke-width="2"/>`;
 return `<svg class="field-image" viewBox="0 0 104 70" aria-label="${closeup?'Sample frame detail with dent circled':'Sample east entrance overview'}" role="img"><rect width="104" height="70" fill="#f7f1e4"/>${art}</svg>`;
}
function roomStrip(rooms){
 return `<div class="room-strip" aria-hidden="true">${Array.from({length:rooms},(_,i)=>`<svg viewBox="0 0 30 30" class="${i>=2?'extra-room':''}"><path d="M11 27H3V3H27V27H21" stroke="currentColor" stroke-width="2.3" fill="currentColor" fill-opacity=".09"/><path d="M11 27V17A10 10 0 0 1 21 27" stroke="currentColor" stroke-width=".9" fill="none"/></svg>`).join('')}</div>`;
}
const action = (task,text,cls='tiny',symbol='') => `<button type="button" class="${cls}" data-do="${task}">${symbol?icon(symbol,16):''}${text}</button>`;
const smallLabel = text => `<div class="wf-label">${text}</div>`;
function decisions() {
  const option = (task,text,label) => `<button type="button" data-do="${task}" aria-label="${label}">${text}</button>`;
  return `<div class="choices">
    <div role="group" aria-label="Set a follow-up"><span>Call again</span><div>${Object.entries(days).map(([task,name])=>option(task,name.slice(0,3),'Call '+name)).join('')}</div></div>
    <div role="group" aria-label="Close estimate"><span>Close estimate</span><div>${Object.entries(outcomes).map(([task,name])=>option(task,name,'Close estimate as '+name.toLowerCase())).join('')}</div></div>
    ${action('undo','Undo','quiet')}</div>`;
}
function callList() {
  const {active}=state;
  const [street,owner,,,note] = calls[active];
  const count = calls.filter((_,i)=>pending(i)).length;
  const step = stepFor(active);
  const status = i => days[stepFor(i)] || outcomes[stepFor(i)] || (stepFor(i) ? 'Next step' : calls[i][3]);
  const rows = calls.map(([job,who,day],i) => `
    <button type="button" data-do="job-${i}" aria-pressed="${active===i}" class="callrow ${outcomes[stepFor(i)]?'closed':''}">
      <strong>${job}<small>Estimate sent ${day}</small></strong><span>${who}</span>
      <span class="status ${!stepFor(i)&&i===0?'late':''}">${status(i)}</span>${icon(active===i?'down':'right',16)}
    </button>`).join('');
  const detail = days[step] ? `The team can see that ${owner} will call ${street} on ${days[step]}.`
    : outcomes[step] ? `You closed the ${street} estimate as ${outcomes[step].toLowerCase()}. No further calls are due.`
    : step ? `You logged the call for ${owner}. What happens next?` : note;
  const controls = !step ? action('mark','Mark as called','tiny','check')
    : step==='mark' ? decisions()
    : `<div class="queueActions">${count?action('another','Next open call','tiny','right'):''}
        ${action('undo','Undo call','quiet','reset')}</div>`;
  return `<div class="sheethead"><div><h4>Monday’s call list</h4><p>Choose a job and log a call.</p></div>
    ${callGauge(count)}<div class="openCount">${count} open<small>${!stepFor(0)?'1 overdue':count?'0 overdue':'All handled'}</small></div></div>
    <div class="jobs" role="group" aria-label="Choose an estimate">
      <div class="callrow labels"><span>Job</span><span>Owner</span><span>Call due</span><span></span></div>${rows}
    </div>
    <div class="memo ${step?'recorded':''}">
      <div class="memoTitle">${smallLabel(street+' / '+(step==='mark'?'Call logged':status(active)))}
        <span>${!step?'Step 1 of 2':step==='mark'?'Step 2 of 2':'Done'}</span></div>
      <p>${detail}</p>${controls}
    </div>`;
}
function clientFile() {
  const ready = fileStep===2;
  const copy = [
    'The bank statement stops at page two of three. Prepare a request for the missing page before the bookkeeper starts.',
    '“Could you send the last page of the May bank statement?” Your team checks this draft. Nothing has been sent.',
    'The file now has all three pages. The bookkeeper can reconcile the account and decide whether to close the month.'
  ];
  return `<div class="sheethead"><div><h4>Month-end records</h4><p>Client file · May</p></div><b class="openCount">${ready?'3 of 3':'2 of 3'}<small>Complete items</small></b></div>
    <div class="kv"><strong>Vendor bills</strong><span>Received ${icon('check')}</span></div>
    <div class="kv"><strong>Payroll register</strong><span>Received ${icon('check')}</span></div>
    <div class="kv"><strong>Bank statement</strong>${ready?`<span>Received ${icon('check')}</span>`:'<b class="late">Page 3 missing</b>'}</div>
    <div class="memo ${ready?'recorded':''}">${smallLabel(['File on hold','Draft for review','Ready for the bookkeeper'][fileStep])}<p>${copy[fileStep]}</p>
    ${fileStep===0?action('request','Draft a request','tiny','paper'):fileStep===1?action('receive','Add sample page 3','tiny','plus'):action('reset','Try again','quiet','reset')}</div>`;
}
function workSample(id) {
  if (id===files) return clientFile();
  if (id===sales) return callList();
  const {rooms,reviewed,attached,draftReady}=state;
  let body;
  if (id===estimate) {
 body=`<div class="sheethead"><h4>Lake Avenue</h4><span class="small">Interior paint</span></div><div class="kv"><div>Original quote <small>2 rooms at $650 each</small></div><b>$1,300</b></div>
 <div class="kv"><div><strong>Revised room count</strong>${roomStrip(rooms)}</div><div class="counter"><button type="button" aria-label="Remove a room" data-do="less" ${rooms===1?'disabled':''}>${icon('minus',16)}</button><output>${rooms}</output><button type="button" aria-label="Add a room" data-do="more" ${rooms===8?'disabled':''}>${icon('plus',16)}</button></div></div>
 <div class="kv total"><b>Draft total</b><div>${price(rooms*650)}<small>${rooms===2?'No change':(rooms>2?'+':'−')+price(Math.abs(rooms-2)*650)+' from original'}</small></div></div>
 <div class="memo">${smallLabel(reviewed?'Estimator approved the draft':'Waiting for estimator review')}<p>${reviewed?'The draft is ready for the office. Nothing has been sent.':'Check that '+(rooms===1?'the room fits':'all '+rooms+' rooms fit')+' the standard rate and that the customer agreed to the scope.'}</p>${action('review',reviewed?'Reopen draft':'Approve sample quote','tiny',reviewed?'reset':'check')}</div>`;
 }else{
 body=`<div class="sheethead"><h4>Jefferson site</h4><span class="small">Visit 04</span></div><div class="kv"><div><b>Inspector’s notes</b><small>8:10 AM · East entrance · Door frame dented</small></div>${icon('check')}</div><div class="kv evidence"><div>${fieldImage(false)}<span>Entrance overview<small>Figure 1</small></span></div><b>Attached</b></div><div class="kv evidence"><div>${attached?fieldImage(true):'<span class="field-image emptyimage">'+icon('photo',16)+'</span>'}<span>Frame close-up<small>${attached?'Figure 2':'Missing'}</small></span></div>${action('photo',attached?'Remove photo':'Add sample photo','tiny',attached?'minus':'plus')}</div>
 <div class="memo">${smallLabel(!attached?'Draft on hold / 1 missing photo':draftReady?'Ready for reviewer sign-off':'Evidence complete / 2 photos')}<p>${!attached?'The report needs a close-up of the dent. Ask for it while the inspector is still there.':draftReady?'At 8:10 AM the inspector noted a dent in the door frame at the east entrance. See photos 1 and 2. Technical findings await review.':'Both required views are attached. The inspector’s notes can now go into the report.'}</p>${!attached?'<span class="small">Waiting on the inspector</span>':action('draft',draftReady?'Back to evidence':'Prepare draft','tiny',draftReady?'left':'paper')}</div>`;
 }
  return body;
}
function render(sheet, task) {
  const id = sheet.dataset.demo;
  const [symbol,title,caption] = examples[id];
  const changed = id===files ? fileStep : id===sales ? state.history.length || state.active : id===estimate ? state.revised || state.reviewed : state.attached;
  const destination = id===files ? '#home-delivery-title' : home ? (id===sales ? '/sales-follow-up/' : '/services/#'+id) : '#'+id+'-scope';
  const completed = id===files ? fileStep===2 : id===sales ? state.history.some(entry=>entry.step!=='mark') : id===estimate ? state.reviewed : state.draftReady;
  const inquiry = id===files ? '/plan/' : '/plan/?offer='+id+(id===sales?'&amp;intent=setup':'');
  const prompt = id===files ? 'Which documents do you chase?' : id===sales ? 'Could your office cover this call?' : id===estimate ? 'How do you handle a change in scope?' : 'What holds up your reports?';
  const content = `<div class="sheetbar"><span>${icon(symbol)} ${caption}</span><span>Fictional data</span></div>
     <div class="inset">${workSample(id)}</div>
     ${completed ? `<div class="wf-bridge"><strong>${prompt}</strong><a href="${inquiry}" data-cta="demo-${id}">${id===sales?'Free software check':'Get my free plan'} →</a></div>` : ''}
     <div class="sheetfoot"><a href="${destination}" data-cta="demo-scope-${id}">${id===files?'How file review works ↓':home?'View scope &amp; price →':'What’s included ↓'}</a>
       <button data-do="reset" type="button" ${changed?'':'disabled'}>${icon('reset',15)} Reset</button></div>`;
  sheet.setAttribute('aria-label', title+' example');
  const surface = sheet.querySelector('.wf-surface');
  if (surface) surface.innerHTML=content;
  else sheet.innerHTML=`<div class="wf-surface">${content}</div><div role="status" class="wf-notice"></div>`;
  if (!task) return;
  const enabled = '[data-do]:not(:disabled)';
  const next = [...sheet.querySelectorAll(enabled)].find(btn=>btn.dataset.do===task)
    || sheet.querySelector('.memo '+enabled) || sheet.querySelector(enabled);
  next?.focus({preventScroll:true});
  const detail = sheet.querySelector('.memo p').textContent;
  const total = id===estimate ? price(state.rooms*650)+' draft. ' : '';
  sheet.querySelector('.wf-notice').textContent = total + detail;
  if (next && next.getBoundingClientRect().bottom > innerHeight-90)
    next.scrollIntoView({block:'center',behavior:'instant'});
}
// Keep any existing campaign parameters. A generic homepage visit alone
// doesn't select a service or make tracking software a mandatory field.
function choose(id) {
  for (const a of document.querySelectorAll('a[data-cta="hero"],a[data-cta="hero-sample"],a[data-cta="nav"]')) {
    const url = new URL(a.href);
    if (!['/plan/','/plan/sample/'].includes(url.pathname)) continue;
    if (id && id!==files) url.searchParams.set('offer',id);
    else url.searchParams.delete('offer');
    a.href=url.href;
  }
}
if (tabs) {
  tabs.innerHTML=Object.entries(examples).map(([id,[symbol,title]]) =>
    `<button type="button" data-switch="${id}" aria-pressed="${id===sales}">${icon(symbol)} ${title}</button>`).join('');
  tabs.hidden=false;
  tabs.addEventListener('click', event=>{
    const id=event.target.closest('button')?.dataset.switch;
    if (!Object.hasOwn(examples,id)) return;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',tab.dataset.switch===id);
    sheets[0].dataset.demo=id;
    render(sheets[0]);
    choose(id);
  });
} else if (location.pathname==='/sales-follow-up/') {
  choose(sales);
} else {
  function syncAnchor() {
    const slug=location.hash.slice(1).replace(/-scope$/,'');
    choose(Object.hasOwn(examples,slug)?slug:null);
  }
  syncAnchor();
  window.addEventListener('hashchange',syncAnchor);
  // Keep the header's plan link in sync when someone scrolls to the next
  // service instead of using the anchor links.
  if ('IntersectionObserver' in window) {
    const observer=new IntersectionObserver(()=>{
      const section=sheets.map(sheet=>sheet.closest('.wf-service')).find(el=>{
        const bounds=el.getBoundingClientRect();
        return bounds.top<=innerHeight*.4 && bounds.bottom>=innerHeight*.4;
      });
      choose(section?.id);
    },{rootMargin:'-35% 0px -55% 0px'});
    for (const sheet of sheets) observer.observe(sheet.closest('.wf-service'));
  }
}
for (const sheet of sheets) {
  render(sheet);
  sheet.addEventListener('click',event=>{
    const button=event.target.closest('button[data-do]');
    if (!button || button.disabled) return;
    const id=sheet.dataset.demo;
    change(id, button.dataset.do);
    choose(id);
    render(sheet,button.dataset.do);
  });
}
window.addEventListener('pageshow', event=>{
  if (!event.persisted) return;
  state=restore();
  sheets.forEach(sheet=>render(sheet));
});
})();
