#!/usr/bin/env node
// qa-matrix — the design-system consistency matrix, rendered.
//
// Nine checks per route per width:
//   links      two link treatments only (STYLE A / STYLE B), and the invariant
//              that underline + accent never co-occur at REST
//   buttons    two button variants only, one 52px box, PRIMARY carries the
//              arrow and SECONDARY never does
//   section-y  every <section> takes padding-block: var(--section-y), except
//              the homepage hero (SECTION_Y_EXEMPT — sized to one viewport) and
//              sections ending in a thin utility element, which close at 96px
//              (.section--close-96 — the shape is re-derived and checked both
//              ways, so class and markup cannot drift apart)
//   min-11px   nothing renders below 11px
//   contrast   every text/background pair clears WCAG AA
//   widows     multi-line headings do not strand a one-word last line
//   container  one container, max-width 1160px
//   chrome     utility bar + footer are DOM-identical across pages
//   booking    compact mobile launcher and a deliberate native form alternative
//
// Needs Playwright (deliberately not a dependency, as with sweep:mobile):
//   npm i -D playwright && npm run qa:matrix
//   PLAYWRIGHT_PATH=/path/to/node_modules/playwright npm run qa:matrix
// Serves the repo root itself on 127.0.0.1:8141 — no server needed.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { ROOT, STATIC_ROUTES } from "./lib/config.mjs";

const WIDTHS = (process.env.QA_WIDTHS || "1440,1024,768,375").split(",").map(Number);
const ROUTES = process.env.QA_ROUTES ? process.env.QA_ROUTES.split(",") : [...STATIC_ROUTES, "/blog/", "/blog/archive/", "/404.html"];
const PORT = 8141;

// Heading widows: `text-wrap: balance` is a hint browsers cap at a few lines,
// so a residue is expected and documented in CLAUDE.md. The gate is "no worse
// than the recorded baseline", not zero — chasing the rest forces a one-word
// FIRST line on short headings, which is worse. Override with QA_WIDOW_BUDGET.
const WIDOW_BUDGET = Number(process.env.QA_WIDOW_BUDGET ?? 132);

async function loadPlaywright() {
	for (const c of [process.env.PLAYWRIGHT_PATH, "playwright"].filter(Boolean)) {
		try { return await import(c.startsWith("/") ? path.join(c, "index.mjs") : c); } catch { /* next */ }
	}
	console.error("Playwright not found. `npm i -D playwright` or set PLAYWRIGHT_PATH.");
	process.exit(2);
}

function serve() {
	const types = { html: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", json: "application/json", png: "image/png", svg: "image/svg+xml", ico: "image/x-icon", xml: "application/xml", txt: "text/plain", woff2: "font/woff2" };
	const server = http.createServer((req, res) => {
		const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
		let file = path.join(ROOT, p);
		if (p.endsWith("/")) file = path.join(file, "index.html");
		try {
			const data = fs.readFileSync(file);
			res.writeHead(200, { "Content-Type": types[path.extname(file).slice(1)] || "application/octet-stream" });
			res.end(data);
		} catch {
			res.writeHead(404, { "Content-Type": "text/html" });
			try { res.end(fs.readFileSync(path.join(ROOT, "404.html"))); } catch { res.end("not found"); }
		}
	});
	return new Promise((r) => server.listen(PORT, "127.0.0.1", () => r(server)));
}

const audit = (cfg) => {
	const fails = [];
	const add = (check, detail) => fails.push({ check, detail });
	const sel = (el) => {
		const cls = typeof el.className === "string" && el.className.trim()
			? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
		return el.tagName.toLowerCase() + cls;
	};
	const txt = (el) => (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 34);
	const vis = (el) => {
		const cs = getComputedStyle(el);
		if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false;
		const r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0;
	};

	/* ---------- colour helpers ---------- */
	// color-mix() serialises as color(srgb …), not rgb(), so an rgb-only parser
	// silently skips --paper-card and friends. Parse both.
	const parse = (s) => {
		if (!s || s === "transparent") return null;
		const srgb = s.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
		if (srgb) return [+srgb[1] * 255, +srgb[2] * 255, +srgb[3] * 255, srgb[4] === undefined ? 1 : +srgb[4]];
		const m = s.match(/rgba?\(([^)]+)\)/);
		if (!m) return null;
		const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
		return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
	};
	const over = (fg, bg) => fg[3] >= 1 ? fg : [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
	const lum = (c) => {
		const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
		return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
	};
	const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
	// Resolve the painted background GEOMETRICALLY: an absolutely positioned
	// child can paint outside its parent's box, so a naive ancestor walk
	// attributes the wrong backdrop.
	//
	// The test is the element's CENTRE POINT, not full-rect containment. Full
	// containment looks stricter but breaks wherever a child is wider than its
	// background ancestor — which is every page with horizontal overflow at
	// 375px. There the walk found no containing ancestor, fell through to the
	// white default, and reported a shelf of phantom failures: cream headings
	// "on #ffffff" at 1.19:1 that are really cream on ink and perfectly legible.
	const bgOf = (el) => {
		const r = el.getBoundingClientRect();
		const cx = r.left + r.width / 2;
		const cy = r.top + r.height / 2;
		let acc = null;
		for (let n = el; n; n = n.parentElement) {
			const cs = getComputedStyle(n);
			const c = parse(cs.backgroundColor);
			if (!c || c[3] === 0) continue;
			const nr = n.getBoundingClientRect();
			if (n !== el && !(nr.left <= cx && nr.right >= cx && nr.top <= cy && nr.bottom >= cy)) continue;
			acc = acc ? over(acc, c) : c;
			if (acc[3] >= 1) return acc;
		}
		return acc && acc[3] >= 1 ? acc : [255, 255, 255, 1];
	};

	const ACCENT = new Set(cfg.accents);
	const hex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

	/* ---------- 1. two link treatments ---------- */
	// Chrome is not a content link (nav, breadcrumb, utility bar, logo, skip
	// link), and neither is a card/block affordance where the whole card is the
	// link — both are excluded by the link system on purpose.
	// .foot__col is deliberately NOT here. It was added on 2026-08-03 to exempt
	// the footer sitemap columns, then reverted: those links keep a permanent
	// underline by design (see the footer block in the DARK-SURFACE CONTRAST
	// LAYER), so they pass as ordinary STYLE A links and exempting them would
	// only reduce coverage.
	// .stickybook is the fixed mobile booking bar (js/nav.js injects it <=768px).
	// It is CHROME, in the same sense the nav CTA and the utility bar are: a
	// site-level conversion affordance, not a content link. It carries an arrow,
	// and STYLE B is selected BY the arrow, so without this it reports as a link
	// treatment violation for being a filled rust button rather than an accent
	// text link — which is the wrong reading of "two link treatments", exactly as
	// it would be for the nav's "Book a free assessment" button.
	const CHROME = ".nav, .ticker, .crumb, .legal__crumb, .bookhero__crumb, .sechero__crumb, .logo, .skip, .skip-link, .nav__menu, .stickybook";
	// A MARKER LIST is the third documented affordance, alongside a block link
	// and a card title. .buildpage__inds ("Where this one earns its keep." on the
	// 12 build pages) is a four-item index in which the WHOLE ROW is the link and
	// a rust "›" marks it — the same construction as .svc__list, whose rows
	// happen not to be links. Underlining all four draws four rules through a
	// four-item list, so the marker carries the affordance instead. Without this
	// the rows report as "STYLE A without underline", which is the same wrong
	// reading the guard already avoids for a card title.
	const MARKER_LIST = ".buildpage__inds";
	for (const a of document.querySelectorAll("a")) {
		if (!vis(a) || a.classList.contains("btn")) continue;
		if (a.closest(CHROME) || a.classList.contains("logo")) continue;
		if (a.closest(MARKER_LIST)) continue;
		if (a.querySelector("h1,h2,h3,h4,h5,h6,p")) continue;            // block link wrapping a card
		if (a.querySelector("img, svg, picture")) continue;              // image affordance
		// …and the inverse: a card TITLE that is itself the link. Underlining a
		// card title is the wrong reading of "two link treatments" — the title
		// carries the affordance, so it is excluded exactly as a block link is.
		const heading = a.closest("h1, h2, h3, h4, h5, h6");
		if (heading && txt(heading) === txt(a)) continue;
		if (!txt(a)) continue;
		const cs = getComputedStyle(a);
		const underlined = cs.textDecorationLine.includes("underline");
		const col = hex(over(parse(cs.color) || [0, 0, 0, 1], bgOf(a)));
		const accent = ACCENT.has(col);
		// STYLE B is selected by the ARROW, not by the family — the real
		// selector is `a:not(.btn):has(.arr)`. Classifying on font-family
		// instead misreads any STYLE A link that happens to sit inside a mono
		// container (the footer's legal bar is mono, and its Privacy/Terms
		// links are STYLE A links rendered in it).
		if (a.querySelector(".arr")) {
			if (underlined) add("links", `STYLE B underlined at rest: ${sel(a)} "${txt(a)}"`);
			if (!/mono/i.test(cs.fontFamily)) add("links", `STYLE B not mono: ${sel(a)} "${txt(a)}"`);
			if (!accent) add("links", `STYLE B not accent: ${sel(a)} "${txt(a)}" ${col}`);
		} else {
			// STYLE A — currentColor + underline, never accent at rest
			if (!underlined) add("links", `STYLE A without underline: ${sel(a)} "${txt(a)}"`);
			if (accent) add("links", `accent at rest + underline (forbidden pair): ${sel(a)} "${txt(a)}" ${col}`);
		}
	}

	/* ---------- 2. two button variants, one box ---------- */
	for (const b of document.querySelectorAll(".btn")) {
		if (!vis(b)) continue;
		const cs = getComputedStyle(b);
		const primary = b.classList.contains("btn--primary");
		const secondary = b.classList.contains("btn--secondary");
		if (!primary && !secondary) { add("buttons", `neither variant: ${sel(b)} "${txt(b)}"`); continue; }
		if (primary && secondary) add("buttons", `both variants: ${sel(b)} "${txt(b)}"`);
		// One 52px box. Below 620px a long label is allowed to wrap and the box
		// grows downward from the same floor rather than overflowing the screen,
		// so the assertion there is "at least 52", not "exactly 52".
		const h = Math.round(b.getBoundingClientRect().height);
		const floorOnly = window.innerWidth <= 620;
		if (floorOnly ? h < 52 : h !== 52) {
			add("buttons", `height ${h}px (want ${floorOnly ? ">=52" : "52"}): ${sel(b)} "${txt(b)}"`);
		}
		if (cs.borderRadius !== "0px") add("buttons", `radius ${cs.borderRadius}: ${sel(b)} "${txt(b)}"`);
		if (!/mono/i.test(cs.fontFamily)) add("buttons", `not mono: ${sel(b)} "${txt(b)}"`);
		if (cs.textTransform !== "uppercase") add("buttons", `not uppercase: ${sel(b)} "${txt(b)}"`);
		const arr = b.querySelector(".arr");
		const arrShown = arr && getComputedStyle(arr).display !== "none";
		if (primary && !arrShown) add("buttons", `PRIMARY without arrow: ${sel(b)} "${txt(b)}"`);
		if (secondary && arrShown) add("buttons", `SECONDARY with arrow: ${sel(b)} "${txt(b)}"`);
	}

	/* ---------- 3. section padding = var(--section-y) ---------- */
	// Sections sized to the SCREEN rather than to the sitewide rhythm. Each is
	// named individually and justified in CLAUDE.md, so a section drifting off
	// --section-y for no reason still fails — which is the whole point.
	//
	// Matched with el.matches() on a selector that is UNIQUE sitewide, not on
	// sel(): sel() keeps only the first two classes, so `.bookhero` collapses to
	// `section.section.paper` and `#request` to `section.section.paper-2`, both
	// of which name half the pages on the site. Same trap CLOSE_96_OTHER notes.
	//
	// `bottom: null` means "the sitewide --section-y".
	const SECTION_Y_EXEMPT = [
		// The homepage hero: sized to fit the nav→first-dark-band run inside one
		// 900px viewport (styles.css, HERO block).
		{ sel: "section.hero", top: "96px", bottom: "96px" },
		// /book/: advisor and launcher now share a compact opening. #request
		// is the launcher anchor within that hero, not a second padded section.
		{ sel: "section.bookhero", top: window.innerWidth <= 768 ? "38px" : "52px", bottom: window.innerWidth <= 768 ? "38px" : "48px" },
		// Every other page hero (2026-09-01): the homepage's 96/96, one entry per
		// class so a hero class that drifts is named in the failure. See the
		// PAGE HEROES note in the HERO block of styles.css.
		{ sel: "section.pagehero", top: "96px", bottom: "96px" },
		{ sel: "section.sechero", top: "96px", bottom: "96px" },
		{ sel: "section.cr-hero", top: "96px", bottom: "96px" },
		{ sel: "section.story-hero", top: "96px", bottom: "96px" },
		{ sel: "section.thankshero", top: "96px", bottom: "96px" },
		{ sel: "section.bloghero", top: "96px", bottom: "96px" },
		// Single-section pages: 96 on top, and the bottom is the page's last
		// closing step, so it keeps --section-y like every other final section.
		{ sel: "section.legal-hero", top: "96px", bottom: null },
		{ sel: "section.nf", top: "96px", bottom: null },
		// Genuine thin banners — the one padding override the VERTICAL RHYTHM
		// LAYER allows. Each is a single line of mono text between hairlines
		// (the city NAP line, "also serving" and "from the catalog" link rows),
		// generated by scripts/render-cities.mjs and build-build-pages. They
		// shipped 2026-08-09 without being named here and failed this check
		// silently on ~20 routes until the 2026-09-01 rhythm pass.
		{ sel: "section.napband", top: "32px", bottom: "32px" },
		{ sel: "section.citylinks", top: "32px", bottom: "32px" },
		{ sel: "section.buildlinks", top: "32px", bottom: "32px" },
	];
	// A section whose LAST element is a thin utility element closes at 96px
	// (styles.css, "terminal utility elements close early"). CSS cannot select
	// that shape — `p > a:only-child` also matches any prose paragraph holding
	// one link — so the stylesheet uses an authored `.section--close-96` class
	// and this guard re-derives the REAL test. Checking both directions is the
	// point: the class without the shape, or the shape without the class, both
	// fail, so the two can never drift apart.
	//
	// CLOSE_96_OTHER is the escape hatch, and it is an ALLOWLIST so it cannot
	// become one. These sections take the 96px close for a reason that is NOT
	// the terminal-element rule, are named individually, and each must justify
	// itself in CLAUDE.md. Anything else carrying the class without the shape
	// still fails. Keyed by id: sel() collapses to `section.section.paper` for
	// half the page and would exempt the wrong sections.
	//   #about — the founder section. Its last element is .bio, a content
	//   block, so it does not "end thin"; it closes early because the press row
	//   and the photo card now bottom out on the same line, which is already a
	//   hard horizontal ending.
	//   (#problem was listed here until 2026-08-03. It ended in .prose-2, a
	//   content block, and was allowlisted because its tail was the .deco-amp
	//   glyph's panel. Both facts changed: the glyph came off the section, and
	//   "How we work →" moved out of the prose onto its own line as
	//   p.section-action — whose whole text IS the link, so #problem now
	//   satisfies the REAL terminal-element test and needs no escape hatch.
	//   Removed rather than left in place: the allowlist only means anything
	//   while every entry still needs to be there.)
	const CLOSE_96_OTHER = new Set(["about"]);
	const endsThin = (s) => {
		const wrap = s.querySelector(":scope > .wrap") || s;
		const kids = [...wrap.children].filter(vis);
		const last = kids[kids.length - 1];
		if (!last) return false;
		if (last.classList.contains("buildstrip")) return true;      // rule-bounded strip
		const a = last.querySelector(":scope > a:only-child");        // lone action link:
		if (!a || !a.querySelector(".arr")) return false;             //  …carries an arrow
		if (a.classList.contains("btn")) return false;                //  …is NOT a button —
		//   /services/#builds-cta ends in a lone .btn--primary whose text is the
		//   whole paragraph. A filled 52px conversion CTA is a content block, not
		//   a thin utility element, so it keeps the full closing step. Same
		//   `a:not(.btn)` exclusion the LINK SYSTEM makes for STYLE B.
		const whole = (last.textContent || "").replace(/\s+/g, " ").trim();
		const link = (a.textContent || "").replace(/\s+/g, " ").trim();
		return whole === link;                                        //  …and IS the paragraph
	};
	const wantY = getComputedStyle(document.documentElement).getPropertyValue("--section-y").trim();
	for (const s of document.querySelectorAll("main section, body > section")) {
		if (!vis(s)) continue;
		const cs = getComputedStyle(s);
		const exempt = SECTION_Y_EXEMPT.find((e) => s.matches(e.sel));
		const thin = endsThin(s);
		const allowed = CLOSE_96_OTHER.has(s.id);
		const tagged = s.classList.contains("section--close-96");
		// shape => class (always), and class => shape OR a named allowlist entry
		if (thin && !tagged) {
			add("section-y", `${sel(s)} ends thin but is NOT tagged .section--close-96`);
			continue;
		}
		if (tagged && !thin && !allowed) {
			add("section-y", `${sel(s)} tagged .section--close-96 but does not end thin and is not in CLOSE_96_OTHER`);
			continue;
		}
		const wantTop = (exempt && exempt.top) || wantY;
		const wantBottom = (exempt && exempt.bottom) || (thin || (tagged && allowed) ? "96px" : wantY);
		if (cs.paddingTop !== wantTop || cs.paddingBottom !== wantBottom) {
			add("section-y", `${sel(s)} ${cs.paddingTop}/${cs.paddingBottom} (want ${wantTop}/${wantBottom})`);
		}
	}

	/* ---------- 4. nothing below 11px ---------- */
	for (const el of document.querySelectorAll("body *")) {
		if (!vis(el)) continue;
		const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim()).length;
		if (!own) continue;
		const fs2 = parseFloat(getComputedStyle(el).fontSize);
		if (fs2 < 10.995) add("min-11px", `${sel(el)} ${fs2}px "${txt(el)}"`);
	}

	/* ---------- 5. AA contrast ---------- */
	for (const el of document.querySelectorAll("body *")) {
		if (!vis(el)) continue;
		if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
		if (el.closest(cfg.contrastExempt)) continue;
		const cs = getComputedStyle(el);
		const fg = parse(cs.color);
		if (!fg) continue;
		const bg = bgOf(el);
		const r = ratio(over(fg, bg), bg);
		const size = parseFloat(cs.fontSize);
		const bold = parseInt(cs.fontWeight, 10) >= 700;
		const large = size >= 24 || (size >= 18.66 && bold);
		const floor = large ? 3 : 4.5;
		if (r < floor - 0.005) add("contrast", `${sel(el)} ${r.toFixed(2)}:1 (need ${floor}) ${hex(fg)} on ${hex(bg)} @${size}px "${txt(el)}"`);
	}

	/* ---------- 7. one container ---------- */
	for (const w of document.querySelectorAll(".wrap")) {
		if (!vis(w)) continue;
		const mw = getComputedStyle(w).maxWidth;
		if (mw !== "1160px") add("container", `${sel(w)} max-width ${mw}`);
	}

	/* ---------- 8. chrome shape ---------- */
	const shape = (el) => {
		if (!el) return "NONE";
		const out = [];
		(function walk(n, d) {
			out.push("  ".repeat(d) + n.tagName.toLowerCase() + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).sort().join(".") : ""));
			for (const c of n.children) walk(c, d + 1);
		})(el, 0);
		return out.join("\n");
	};

	/* ---------- booking composition (only the booking destination) ---------- */
	if (location.pathname === "/book/") {
		const launch = document.getElementById("calLaunch");
		const choice = document.getElementById("requestChoice");
		const summary = choice?.querySelector(":scope > summary");
		const request = document.getElementById("request");
		const panel = document.getElementById("calPanel");
		if (!launch || !vis(launch)) add("booking", "calendar launcher is not visible");
		else if (window.innerWidth <= 768) {
			const box = launch.getBoundingClientRect();
			if (box.top < 0 || box.bottom > window.innerHeight) add("booking", "mobile launcher falls outside the first screen");
		}
		if (!(choice instanceof HTMLDetailsElement) || !summary || !vis(summary)) add("booking", "request form needs a visible native disclosure");
		else if (choice.open) add("booking", "alternative form is expanded before it is chosen");
		if (!request?.contains(launch)) add("booking", "booking navigation anchor does not lead to the launcher");
		if (!panel?.hidden || launch?.getAttribute("aria-expanded") !== "false" || document.querySelector("#calEmbed iframe")) add("booking", "calendar starts before deliberate activation");
		if (panel && parseFloat(getComputedStyle(panel).scrollMarginTop) < document.querySelector(".nav").offsetHeight) add("booking", "calendar panel scroll offset does not clear the sticky header");
	}

	/* ---------- 6. heading widows (mutates: run last) ---------- */
	let widows = 0;
	const widowList = [];
	for (const h of document.querySelectorAll("h1, h2, h3, .h1, .h2")) {
		if (!vis(h)) continue;
		if (h.querySelector(".hm-line")) continue;   // structurally-lined hero
		const original = h.innerHTML;
		const words = (h.textContent || "").trim().split(/\s+/).filter(Boolean);
		if (words.length < 2) continue;
		h.innerHTML = words.map((w) => `<span data-w>${w}</span>`).join(" ");
		const spans = [...h.querySelectorAll("[data-w]")];
		const tops = spans.map((s) => Math.round(s.getBoundingClientRect().top));
		const lastTop = Math.max(...tops);
		const onLast = tops.filter((t) => t === lastTop).length;
		const lines = new Set(tops).size;
		h.innerHTML = original;
		if (lines > 1 && onLast === 1) { widows++; widowList.push(`${sel(h)} "${words.join(" ").slice(0, 44)}"`); }
	}

	return {
		fails,
		widows,
		widowList,
		footShape: shape(document.querySelector("footer")),
		barShape: shape(document.querySelector(".ticker")),
	};
};

const pw = await loadPlaywright();
const server = await serve();
const browser = await pw.chromium.launch();

const CFG = {
	// Every accent hex the palette can paint as TEXT, normalised.
	accents: ["#c6401e", "#aa371a", "#e86a3e", "#a93517", "#922e13"],
	// WCAG 1.4.3 exempts logotypes; the PRIMARY button label is a documented,
	// deliberate site-wide exception (see CLAUDE.md, BUTTONS).
	contrastExempt: ".amp, .logo, .btn--primary",
};

const results = [];
const footShapes = new Map();
const barShapes = new Map();
let totalWidows = 0;

for (const width of WIDTHS) {
	const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
	for (const route of ROUTES) {
		await page.goto(`http://127.0.0.1:${PORT}${route}`, { waitUntil: "networkidle" });
		await page.evaluate(() => document.fonts.ready);
		const r = await page.evaluate(audit, CFG);
		totalWidows += r.widows;
		results.push({ route, width, fails: r.fails, widows: r.widows, widowList: r.widowList });
		if (width === WIDTHS[0]) {
			if (!footShapes.has(r.footShape)) footShapes.set(r.footShape, []);
			footShapes.get(r.footShape).push(route);
			if (!barShapes.has(r.barShape)) barShapes.set(r.barShape, []);
			barShapes.get(r.barShape).push(route);
		}
	}
	await page.close();
}
await browser.close();
server.close();

/* ---- chrome identity is a cross-page property, folded back in as a check ----
   Three routes are documented, deliberate reductions rather than drift:
   /privacy/, /terms/ and /404.html carry no utility bar and a cut-down footer
   by existing design (see CLAUDE.md, "Top utility bar"). They are named here so
   the exception is visible in the source instead of silently passing. */
const CHROME_MINIMAL = new Set(["/privacy/", "/terms/", "/404.html"]);
const biggest = (m) => [...m.entries()].sort((a, b) => b[1].length - a[1].length)[0];
const [, footMajority] = biggest(footShapes);
const [, barMajority] = biggest(barShapes);
for (const r of results) {
	if (r.width !== WIDTHS[0]) continue;
	if (CHROME_MINIMAL.has(r.route)) continue;
	if (!footMajority.includes(r.route)) r.fails.push({ check: "chrome", detail: "footer DOM differs from the shared footer" });
	if (!barMajority.includes(r.route)) r.fails.push({ check: "chrome", detail: "utility bar DOM differs from the shared bar" });
}

const CHECKS = ["links", "buttons", "section-y", "min-11px", "contrast", "widows", "container", "chrome", "booking"];
const cell = (route, check) => {
	const rows = results.filter((r) => r.route === route);
	if (check === "widows") {
		const w = rows.reduce((n, r) => n + r.widows, 0);
		return w === 0 ? "pass" : String(w);
	}
	const n = rows.reduce((a, r) => a + r.fails.filter((f) => f.check === check).length, 0);
	return n === 0 ? "pass" : `FAIL ${n}`;
};

console.log(`\nQA MATRIX — ${ROUTES.length} routes × ${WIDTHS.join("/")}px\n`);
const head = ["route".padEnd(46), ...CHECKS.map((c) => c.padEnd(9))].join("| ");
console.log(head);
console.log("-".repeat(head.length));
let hardFails = 0;
for (const route of ROUTES) {
	const cells = CHECKS.map((c) => cell(route, c));
	hardFails += CHECKS.filter((c) => c !== "widows").reduce((a, c) => a + (cell(route, c) === "pass" ? 0 : 1), 0);
	console.log([route.padEnd(46), ...cells.map((c) => c.padEnd(9))].join("| "));
}

const detail = new Map();
for (const r of results) for (const f of r.fails) {
	const k = `${f.check} :: ${f.detail}`;
	if (!detail.has(k)) detail.set(k, new Set());
	detail.get(k).add(`${r.route}@${r.width}`);
}
if (detail.size) {
	console.log(`\n--- ${detail.size} distinct finding(s) ---`);
	for (const [k, where] of [...detail.entries()].sort()) {
		const w = [...where];
		console.log(`  ${k}\n      ${w.length} occurrence(s): ${w.slice(0, 3).join(", ")}${w.length > 3 ? " …" : ""}`);
	}
}
console.log(`\nheading widows: ${totalWidows} (budget ${WIDOW_BUDGET}, documented residue)`);
console.log(`distinct footer shapes: ${footShapes.size}   distinct utility-bar shapes: ${barShapes.size}`);
const widowFail = totalWidows > WIDOW_BUDGET;
console.log(hardFails === 0 && !widowFail ? "\nALL ROWS PASS." : `\n${hardFails} failing cell(s)${widowFail ? " + widow budget exceeded" : ""}.`);
process.exit(hardFails === 0 && !widowFail ? 0 : 1);
