/**
 * Site analytics — every Plausible custom event on the static site lives
 * HERE or next to the intake in js/workflow-plan.js (the /book/ pages add
 * booking events inline; the Score app has its own mapping in
 * ai-ready-score/lib/analytics.ts). The full event
 * contract, funnel mapping, and no-PII rule: analytics-events.md.
 *
 * Cookieless (Plausible), first-party (script + events proxied at /js/pa.js
 * and /api/event — see functions/). Props carry only page paths, placement
 * labels, slugs, and coarse bands. Never a name, email, phone, free text,
 * or raw score.
 *
 *   cta_book_click        { page, location }   booking intent
 *   cta_score_click       { page, location }   tool engagement intent
 *   book_amazon_click     { page, book, location } outbound book interest
 *
 * `location` on cta_book_click comes from the link's own `data-cta` attribute,
 * which every booking CTA carries (16 distinct placements — ticker, nav,
 * footer, final-cta, hero, page-hero, door, calculator, faq-strip, prose,
 * breadcrumb, contact-cta, security-reviewer, story-close, legal, not-found).
 * Stamped by scripts/stamp-cta.mjs, asserted by scripts/check-cta.mjs, which
 * runs in build:static. /score links still use the region inference below.
 *
 *   calculator_interacted { page, industry, team_band, at } first-touch · cta-click
 *   guide_read            { page, guide }      75% scroll depth, once
 *   calculator_emailed    { page, industry, team_band }  accepted estimate request
 *
 * Microsoft Ads UET (tag 343267453) also lives here — base loader at the foot
 * of this file, conversion pushes ride the SAME trigger points as the
 * Plausible events (never a separate listener, so the two systems can't
 * disagree about what counts). Two goals:
 *   book_appointment  — /book/ inline block, on calendly.event_scheduled
 *   submit_lead_form  — /book/ inline block on the fallback form's `ok`
 *                       response; an accepted .estimate-form request (below); the
 *                       Score app fires its own on an accepted report request
 * Unlike Plausible, UET sets cookies (Microsoft's MUID) — disclosed on
 * /privacy/, and the reason the CSP allows bat.bing.net (see _headers).
 */
(function () {
  function fire(name, props) {
    try {
      if (typeof window.plausible === "function") {
        window.plausible(name, { props: props });
      }
    } catch (_) { /* optional analytics must not break a funnel control */ }
  }
  // Microsoft Ads conversion push. Safe before — or entirely without — the UET
  // base tag at the foot of this file: uetq is a plain array until bat.js
  // consumes it, so on dev/preview hosts (where the loader never runs) these
  // pushes are inert.
  function uet(action, label) {
    window.uetq = window.uetq || [];
    window.uetq.push("event", action, {
      event_category: action === "book_appointment" ? "appointment" : "lead",
      event_label: label,
    });
  }
  var PAGE = location.pathname;

  // Keep first-touch campaign identifiers and the public Score phase through
  // internal browsing. Never persist arbitrary query text or contact details.
  var JOURNEY_KEY = "mm:journey";
  var journey = {};
  var campaignKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  // Same public identifier policy as emails/intake-context.js.
  function safeCampaign(v) {
    return typeof v === "string" && /^[a-z0-9._~-]{1,100}$/i.test(v)
      && /[a-z]/i.test(v) && !/(?:\d[._~-]*){10}/.test(v)
      && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
  }
  try {
    var stored = JSON.parse(sessionStorage.getItem(JOURNEY_KEY) || "{}");
    campaignKeys.forEach(function (key) { if (safeCampaign(stored[key])) journey[key] = stored[key]; });
    if (stored.ctx === "score" && /^(map|prove|expand)$/.test(stored.phase)) {
      journey.ctx = "score"; journey.phase = stored.phase;
    }
  } catch (_) { /* storage unavailable or invalid — current URL still works */ }
  var incoming = new URLSearchParams(location.search);
  // Capture one tagged arrival, never fill gaps with parts of a later campaign.
  if (!campaignKeys.some(function (key) { return !!journey[key]; })) {
    campaignKeys.forEach(function (key) {
      var value = incoming.get(key);
      if (safeCampaign(value)) journey[key] = value;
    });
  }
  if (incoming.get("ctx") === "score" && /^(map|prove|expand)$/.test(incoming.get("phase") || "")) {
    journey.ctx = "score"; journey.phase = incoming.get("phase");
  }
  try { sessionStorage.setItem(JOURNEY_KEY, JSON.stringify(journey)); } catch (_) { /* optional attribution */ }

  // Campaign belongs to the tab. Service and payment questions belong only to
  // the current link. Read the demo again on submit, including after Back/undo.
  var actions = {
    "sales-follow-up": ["call-logged", "call-scheduled", "estimate-won", "estimate-lost"],
    "estimate-assistant": ["quote-revised", "quote-approved"],
    "field-report-assistant": ["photo-added", "report-drafted"],
    "private-ai-workspace": [],
    "managed-automation": []
  };
  function selection(params) {
    var result = {};
    var offer = (params.get("offer") || "").trim().toLowerCase();
    if (offer === "payments") {
      result.payments = true;
      offer = (params.get("service") || "").trim().toLowerCase();
    }
    if (Object.prototype.hasOwnProperty.call(actions, offer)) {
      result.offer = offer;
      if (offer === "sales-follow-up" && params.get("intent") === "setup") result.intent = "setup";
    }
    return result;
  }
  function intakeContext() {
    var result = selection(new URLSearchParams(location.search));
    campaignKeys.forEach(function (key) { if (journey[key]) result[key] = journey[key]; });
    var offer = result.offer;
    if (offer) {
      try {
        var action = sessionStorage.getItem("mm:demo:v1:" + offer);
        if (actions[offer].includes(action)) result.demoAction = action;
      } catch (_) { /* storage is optional */ }
    }
    return result;
  }
  window.mmIntakeContext = intakeContext;
  // Only fixed categories enter custom event properties, even if a campaign
  // tag or restored request contains unexpected text. Never copy context.
  function leadSource(ctx) {
    var source = typeof ctx.utm_source === "string" ? ctx.utm_source.toLowerCase() : "";
    var medium = typeof ctx.utm_medium === "string" ? ctx.utm_medium.toLowerCase() : "";
    if (source === "revnu") return "revnu";
    if (medium === "email") return "email";
    if (["cpc", "ppc", "paid", "paid_social"].includes(medium)) return "paid";
    if (source === "partner" || medium === "referral") return "partner";
    return campaignKeys.some(function (k) { return !!ctx[k]; }) ? "other" : "untagged";
  }
  function funnelProps(props, context, path) {
    var ctx = context || intakeContext();
    if (ctx.offer !== "sales-follow-up") return props;
    props.offer = "sales-follow-up";
    props.intent = ctx.intent === "setup" ? "setup" : /^\/book\/?$/.test(path || PAGE) ? "assessment" : "plan";
    props.lead_source = leadSource(ctx);
    return props;
  }
  window.mmFunnelProps = funnelProps;

  // A sample-link click is intent, not proof that the destination appeared.
  // Count a visible sample document once, including direct landings. A tab
  // opened in the background waits until it is shown; this is not "read".
  if (/^\/plan\/sample\/?$/.test(PAGE)) {
    var sampleViewed = false;
    function sampleView() {
      if (sampleViewed || document.visibilityState === "hidden") return;
      sampleViewed = true;
      document.removeEventListener("visibilitychange", sampleView);
      fire("workflow_plan_sample_view", funnelProps({ page: PAGE }));
    }
    document.addEventListener("visibilitychange", sampleView);
    sampleView();
  }

  function carryJourney(a) {
    if ((a.getAttribute("href") || "").charAt(0) === "#") return;
    var u;
    try { u = new URL(a.href, location.href); } catch (_) { return; }
    if (u.origin !== location.origin || !/^\/(?:(?:book|score|plan)(?:\/|$)|sales-follow-up\/?$)/.test(u.pathname)) return;
    if (PAGE === "/pricing/" && (a.getAttribute("data-cta") === "payments-plan" || a.getAttribute("data-cta") === "pricing-payments")) {
      var pricing = intakeContext();
      var requested = pricing.offer;
      if (requested) {
        u.searchParams.set("service", requested);
        if (pricing.intent) u.searchParams.set("intent", pricing.intent);
        if (a.getAttribute("data-cta") === "payments-plan" && requested !== "sales-follow-up") {
          a.textContent = "Ask about project payments in my plan →";
        }
      }
    }
    if (/^\/(book|plan(?:\/sample)?)\/?$/.test(PAGE) && /^\/(book|plan(?:\/sample)?)\/?$/.test(u.pathname)
        && !u.searchParams.has("offer") && !u.searchParams.has("service")) {
      var selected = intakeContext();
      if (selected.payments) u.searchParams.set("offer", "payments");
      if (selected.offer) u.searchParams.set(selected.payments ? "service" : "offer", selected.offer);
      if (selected.intent) u.searchParams.set("intent", selected.intent);
    }
    Object.keys(journey).forEach(function (key) {
      if (!u.searchParams.has(key)) u.searchParams.set(key, journey[key]);
    });
    a.href = u.href;
  }
  // Normal links preserve open-in-new-tab, keyboard activation and copy-link
  // behavior. Only the known public journey identifiers are carried forward.
  document.querySelectorAll("a[href]").forEach(carryJourney);

  // Capture before the demo replaces its buttons. Count each fictional edit
  // category at most once per document, regardless of job switches or resets.
  var salesEvents = {
    mark: "call-logged", wednesday: "call-scheduled", thursday: "call-scheduled",
    friday: "call-scheduled", closejob: "estimate-won", lost: "estimate-lost"
  };
  var demoSeen = {};
  document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest('[data-demo="sales-follow-up"] button[data-do]');
    if (!button || button.disabled) return;
    var key = button.getAttribute("data-do");
    if (!Object.prototype.hasOwnProperty.call(salesEvents, key)) return;
    var action = salesEvents[key];
    if (demoSeen[action]) return;
    demoSeen[action] = true;
    fire("sales_demo_action", { page: PAGE, action: action, lead_source: leadSource(journey) });
  }, true);

  var calendarOpened = false, requestStarted = false;
  document.addEventListener("click", function (e) {
    if (!calendarOpened && e.target.closest && e.target.closest("#calLaunch")) {
      calendarOpened = true;
      fire("calendly_opened", funnelProps({ page: PAGE }));
    }
  });
  document.addEventListener("input", function (e) {
    if (!requestStarted && e.target.closest && e.target.closest("#assessForm") && e.target.id !== "company_url") {
      requestStarted = true;
      fire("booking_form_started", funnelProps({ page: PAGE }));
    }
  });

  // Coarse headcount bands — the no-PII contract allows the band, never the
  // number. Shared by calculator_interacted and calculator_emailed.
  function teamBand(v) {
    v = Number(v) || 0;
    if (v <= 10) return "1\u201310";
    if (v <= 25) return "11\u201325";
    if (v <= 50) return "26\u201350";
    if (v <= 100) return "51\u2013100";
    return "100+";
  }

  /* ---------- CTA clicks: /book and /score links, placement-tagged ------- */
  // `data-cta` in the markup is AUTHORITATIVE. Every booking CTA carries one
  // (stamped by scripts/stamp-cta.mjs, asserted by scripts/check-cta.mjs), and
  // the blog chrome carries the same three in templates.mjs.
  //
  // The region inference below used to be the only source, and it was wrong in
  // both directions:
  //   * 16 links matched nothing and fired NOTHING — the /pricing/ FAQ strip,
  //     /security/, /contact/, /404.html and nine in-prose links.
  //   * `.hero__cta` is a shared CTA-ROW wrapper, not the hero. 35 of the 36
  //     links it labelled "hero" were not heroes: 30 were the pre-footer
  //     `.final` band, two were page heroes, three were /work/marcus/ mid-page
  //     CTAs. Only the homepage's was real.
  // It is kept, corrected, purely so a newly added link is never silently
  // untracked. In practice it should be dead code — `cta:check` fails the build
  // on an unstamped /book link. It still carries the /score links, which are
  // not stamped.
  function placementOf(a) {
    if (a.closest(".ticker")) return "ticker";
    if (a.closest("header.nav")) return "nav";
    if (a.closest(".foot")) return "footer";
    if (a.closest("section.final")) return "final-cta"; // pre-footer band
    if (a.closest(".paths")) return "door";
    if (a.closest(".calcband")) return "calculator"; // homepage ROI band
    if (a.closest("section.hero")) return "hero"; // the homepage hero only
    if (a.closest(".pagehero, .sechero, .cr-hero, .bookhero")) return "page-hero";
    // The /calculator/ page: its CTAs sit outside .roi, so key off the path
    // (nav/footer/ticker already returned above).
    if (PAGE.indexOf("/calculator") === 0) return "calculator";
    return null;
  }

  var bookAmazonPaths = {
    "ai-ready-owner": "/dp/B0HL7V32R1",
    "what-the-machine-cannot-do": "/dp/B0HL7R2BZF"
  };

  document.addEventListener(
    "click",
    function (e) {
      var t = e.target;
      var a = t && t.closest ? t.closest("a[href]") : null;
      if (!a) return;
      if ((a.getAttribute("href") || "").charAt(0) === "#") return;
      carryJourney(a);
      var destination;
      try { destination = new URL(a.href, location.href); } catch (_) { return; }
      // Explicit book/destination pairs keep unrelated outbound links out of
      // this event. A retailer click records interest, never a purchase or an
      // ad conversion; destination URLs and query text do not enter props.
      var book = a.getAttribute("data-book");
      var bookPlacement = a.getAttribute("data-book-placement");
      var bookPath = bookAmazonPaths[book];
      if (typeof bookPath === "string" &&
          (bookPlacement === "hero" || bookPlacement === "book-detail") &&
          destination.origin === "https://www.amazon.com" &&
          !destination.username && !destination.password &&
          (destination.pathname === bookPath || destination.pathname === bookPath + "/")) {
        fire("book_amazon_click", { page: PAGE, book: book, location: bookPlacement });
      }
      if (destination.origin !== location.origin) return;
      var href = destination.pathname;
      if (href === "/sales-follow-up/callback-check.xlsx") {
        // A click does not confirm a completed transfer or a submitted lead.
        fire("callback_sheet_download", {
          page: PAGE, location: a.getAttribute("data-cta") || "unlabelled", lead_source: leadSource(journey)
        });
        return;
      }
      var name =
        /^\/score(?:\/|$)/.test(href)
          ? "cta_score_click"
          : /^\/book(?:\/|$)/.test(href)
            ? "cta_book_click"
            : /^\/plan\/?$/.test(href)
              ? "cta_plan_click"
              : /^\/plan\/sample\/?$/.test(href)
                ? "workflow_plan_sample_click"
                : null;
      if (/^\/sales-follow-up\/?$/.test(href)) name = "sales_follow_up_click";
      if (!name) return;
      // data-cta wins; data-cta-placement is the retired spelling, kept because
      // the Score app's report door may still emit it; then region inference.
      var placement =
        a.getAttribute("data-cta") ||
        a.getAttribute("data-cta-placement") ||
        placementOf(a);
      // Intake/sample links outside old booking regions must not disappear
      // from the funnel (for example, the confirmation page's sample link).
      if (!placement && (name === "cta_plan_click" || name === "workflow_plan_sample_click" || name === "sales_follow_up_click")) placement = "unlabelled";
      if (!placement) return;
      var props = { page: PAGE, location: placement };
      if (name === "sales_follow_up_click") props.lead_source = leadSource(journey);
      else if (name !== "cta_score_click") {
        funnelProps(props, Object.assign({}, journey, selection(destination.searchParams)), href);
      }
      fire(name, props);
    },
    true,
  );

  /* ---------- calculator_interacted: first touch, once per page load ----- */
  // Both calculators: /calculator/ (#calcIndustry/#calcRange) and the
  // homepage band (#bandIndustry/#bandRange). Props are the industry key and
  // a coarse headcount band — never the dollar output.
  // `at` distinguishes the two moments this fires, and it is ONE event rather
  // than two names on purpose: the funnel question is "did they engage with the
  // calculator", and splitting that across two goals makes every rate in
  // analytics-events.md need reassembling by hand.
  //   first-touch — they started moving it. Debounced (below), latched, once.
  //   cta-click   — they clicked the calculator's own booking CTA. This is the
  //                 state they ACTED on, which first-touch cannot tell you: a
  //                 visitor who lands on professional-services/25 and drags to
  //                 construction/80 before booking reports the first pair only.
  (function () {
    var pairs = [
      ["calcIndustry", "calcRange"],
      ["bandIndustry", "bandRange"],
    ];
    // Exactly one pair exists per page (/calculator/ has calc*, the homepage
    // band has band*). The old loop shared one `fired` latch across both, so
    // taking the first present pair is the same behaviour.
    var sel = null, range = null;
    for (var i = 0; i < pairs.length && !sel; i++) {
      var s = document.getElementById(pairs[i][0]);
      var r = document.getElementById(pairs[i][1]);
      if (s && r) { sel = s; range = r; }
    }
    if (!sel) return;

    var touched = false, sent = false, sentCta = false, timer = null;
    function send(at) {
      fire("calculator_interacted", {
        page: PAGE,
        industry: sel.value,
        team_band: teamBand(range.value),
        at: at,
      });
    }

    // Debounced 400ms. `input` on a range fires per pixel of drag, and the
    // latch alone would have reported the FIRST tick of a drag — a visitor
    // hauling the slider from 25 to 60 got recorded at 26. The debounce is
    // what makes the reported value the one they settled on. It can never
    // change how MANY events fire; `sent` decides that.
    function onTouch() {
      touched = true;
      if (sent) return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (sent) return;
        sent = true;
        send("first-touch");
      }, 400);
    }
    sel.addEventListener("change", onTouch);
    range.addEventListener("input", onTouch);

    // The final state, captured at the moment they act on it. Only for someone
    // who actually moved something — an untouched calculator's CTA click is
    // already `cta_book_click { location: "calculator" }` and carries nothing
    // about a calculation that never happened.
    document.addEventListener(
      "click",
      function (e) {
        var a = e.target && e.target.closest
          ? e.target.closest('a[data-cta="calculator"][href^="/book/"]')
          : null;
        if (!a || !touched || sentCta) return;
        sentCta = true;
        // A click inside the debounce window means first-touch never went. Drop
        // it rather than firing both: this event carries the same values, and
        // the pair would double-count one interaction.
        clearTimeout(timer);
        sent = true;
        send("cta-click");
      },
      true,
    );
  })();

  /* ---------- calculator_emailed: accepted estimate requests ----------- */
  // The forms dispatch this only after HTTP success and body.ok === true.
  // Submit attempts, validation errors, and failed requests are not leads.
  // Snapshot inputs belong to the accepted request, even if the user changes
  // the calculator while the response is pending. No email or output values.
  document.addEventListener("mm:estimate-accepted", function (e) {
    var form = e.target;
    if (!form || !form.matches || !form.matches(".estimate-form")) return;
    var detail = e.detail || {};
    var industries = ["professional-services", "retail", "healthcare", "construction", "hospitality"];
    var size = Number(detail.team);
    fire("calculator_emailed", {
      page: PAGE,
      industry: industries.includes(detail.industry) ? detail.industry : "not-specified",
      team_band: Number.isFinite(size) && size >= 1 && size <= 100 ? teamBand(size) : "not-specified",
    });
    // Optional advertising measurement cannot change an accepted form state.
    try { uet("submit_lead_form", PAGE); } catch (_) {}
  });

  /* ---------- guide_read: 75% scroll depth on a guide detail page -------- */
  (function () {
    var m = PAGE.match(/^\/guides\/([^/]+)\/$/);
    if (!m) return;
    var slug = m[1];
    var fired = false;
    var ticking = false;
    function depth() {
      var doc = document.documentElement;
      var total = doc.scrollHeight - window.innerHeight;
      if (total <= 0) return 1;
      return (window.pageYOffset || doc.scrollTop || 0) / total;
    }
    function check() {
      ticking = false;
      if (fired) return;
      if (depth() >= 0.75) {
        fired = true;
        window.removeEventListener("scroll", onScroll);
        fire("guide_read", { page: PAGE, guide: slug });
      }
    }
    function onScroll() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(check);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    check(); // short pages: already past 75% on load
  })();

  /* ---------- Microsoft Ads UET base tag (343267453) --------------------- */
  // Gated to the production hostname, same reasoning as the Score app's
  // Plausible gate: local dev and pages.dev previews must never register a
  // pageLoad or a conversion against the ad account. Off-host, uetq stays a
  // plain array and every uet() push above is a no-op.
  // bat.bing.net is Microsoft's current CDN host for bat.js (the older
  // bat.bing.com also serves it); both are allowed in the CSP (_headers).
  (function () {
    if (!/^(?:www\.)?mainandmachine\.com$/.test(location.hostname)) return;
    window.uetq = window.uetq || [];
    var o = { ti: "343267453", enableAutoSpaTracking: true };
    o.ts = new Date().getTime();
    var n = document.createElement("script");
    n.src = "https://bat.bing.net/bat.js?ti=" + o.ti;
    n.async = 1;
    n.onload = n.onreadystatechange = function () {
      var s = this.readyState;
      if (s && s !== "loaded" && s !== "complete") return;
      o.q = window.uetq;
      window.uetq = new UET(o);
      window.uetq.push("pageLoad");
      n.onload = n.onreadystatechange = null;
    };
    var i = document.getElementsByTagName("script")[0];
    i.parentNode.insertBefore(n, i);
  })();
})();
