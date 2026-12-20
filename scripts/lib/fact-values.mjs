// Single derivation of every data-fact value.
//
// Shared by the WRITER (scripts/render-facts.mjs, which stamps the values into
// committed HTML) and the READER (scripts/check-facts.mjs, which re-derives
// them and fails the build if any stamped span disagrees). Keeping one
// definition here is the whole point: if the two sides derived values
// separately, editing site-facts.json without re-running facts:render would
// look clean to the guard — which is exactly how the "Four taken per year"
// note drifted to "Two" in the 2026-07-31 audit.
//
// Takes COMPANY explicitly rather than importing it, because render-facts.mjs
// GENERATES src/data/company.mjs and so must read the JSON directly.

export const NUMBER_WORDS = [
	"One", "Two", "Three", "Four", "Five", "Six",
	"Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
];

/**
 * "Q4 2026" -> { q: 4, year: 2026, label: "Q4" }.
 *
 * The config stores the YEAR because a guard cannot compare "Q4" to a build
 * date — "Q4" is true once a year, forever, which is exactly the failure mode
 * the guard exists to prevent. The chip renders `label` only, because "Booking
 * Q4 delivery" is what the bar has always said and this change must not alter
 * a word of it.
 */
export function parseBookingQuarter(value) {
	const m = /^Q([1-4])\s+(\d{4})$/.exec(String(value || "").trim());
	if (!m) {
		throw new Error(
			`site-facts.json: booking.quarter must look like "Q4 2026" (got ${JSON.stringify(value)})`,
		);
	}
	const q = Number(m[1]);
	const year = Number(m[2]);
	return {
		q, year,
		label: `Q${q}`,
		// End of the stated quarter, exclusive: the first instant of the next one.
		// UTC throughout — a build runs on whatever timezone the runner happens
		// to have, and a claim about a calendar quarter must not turn over at a
		// different moment depending on where CI is.
		endsAt: Date.UTC(q === 4 ? year + 1 : year, q === 4 ? 0 : q * 3, 1),
	};
}

/**
 * The slot line, derived rather than stored. It read "Four Q4 build slots
 * remain" in site-facts.json, which put the quarter in a second place that
 * nothing kept in step with the chip — a rollover would have left the JSON
 * claiming a quarter the bar no longer showed.
 */
export function buildSlotsLine(COMPANY) {
	const n = COMPANY.buildSlots.remaining;
	const word = NUMBER_WORDS[n - 1] || String(n);
	return `${word} ${parseBookingQuarter(COMPANY.booking.quarter).label} build slots remain`;
}

// Organization-level project range, from one-system configuration to
// the top of a standard sprint. Monthly support and multi-department
// engagements have separate prices.
export function priceRange(COMPANY) {
	const sprint = COMPANY.services.find(s => s.key === "sprint");
	return usd(COMPANY.projectExamples.salesFollowUp.setupUSD) + "–" + usd(sprint.priceHigh);
}

const usd = (n) => "$" + n.toLocaleString("en-US");

// Named examples within a sprint inherit its lower bound. The two payment
// illustrations split existing totals, so they cannot drift when prices move.
export function projectPrices(COMPANY) {
	const { salesFollowUp, estimateAssistant, fieldReportAssistant } = COMPANY.projectExamples;
	const { priceLow, priceHigh } = COMPANY.services.find(s => s.key === "sprint");
	const range = (high) => {
		if (!(high >= priceLow && high <= priceHigh)) throw new Error("Example outside sprint range");
		return usd(priceLow) + "–" + usd(high);
	};
	return {
		"setup": usd(salesFollowUp.setupUSD),
		"setup-care": usd(salesFollowUp.optionalCareMonthlyUSD),
		"estimate": range(estimateAssistant.sprintHighUSD),
		"field-report": range(fieldReportAssistant.sprintHighUSD),
		"setup-half": usd(salesFollowUp.setupUSD / 2),
		"build-total": usd(priceLow),
		"build-quarter": usd(priceLow / 4),
	};
}

/**
 * Every phone spelling the site is allowed to publish, derived from the one
 * canonical number. There is exactly one line — confirmed 2026-08-08; the
 * "480-360-5128 tracking line" that prompted the sweep does not exist and
 * never appeared in this repo.
 */
export function phoneForms(COMPANY) {
	return [COMPANY.phone, COMPANY.phoneE164, COMPANY.phoneHref];
}

export function factValues(COMPANY) {
	const svc = (key) => COMPANY.services.find((s) => s.key === key);

	return {
		...projectPrices(COMPANY),
		"project-range": priceRange(COMPANY),
		"price-audit": svc("audit").price,
		"price-sprint": svc("sprint").price,
		"price-managed": svc("managed").price,
		"price-backoffice": svc("backoffice").price,
		"timeline-audit": svc("audit").timeline,
		"timeline-sprint": svc("sprint").timeline,
		"timeline-backoffice": svc("backoffice").timeline,
		// Added 2026-08-09 with the build-catalog pages. Managed Services has a
		// timeline in site-facts.json ("Ongoing") like every other tier, but no
		// surface had ever stamped it, so the key did not exist — and a build
		// page whose delivering tier is `managed` needs the same four spec rows
		// as one delivered by a sprint.
		"timeline-managed": svc("managed").timeline,
		"audit-floor": usd(svc("audit").priceLow) + "+",
		"sprint-ceiling": usd(svc("sprint").priceHigh),
		"guarantee": COMPANY.guarantee,
		"rollover": COMPANY.rollover,
		"annual-managed": COMPANY.annualManaged,
		// Dated so the scarcity claim is verifiable rather than atmospheric —
		// the site's own guide red-flags an undated slot count. check-facts.mjs
		// fails the build once buildSlots.countedOn is more than 21 days stale.
		"build-slots": `${buildSlotsLine(COMPANY)} (counted ${COMPANY.buildSlots.countedOn})`,
		// The capacity quarter in the top utility bar. Stamped like every other
		// fact, so the 39 hand-written copies of the chip cannot drift from the
		// config and check-facts fails the build if one does. Renders "Q4" — the
		// year lives in the config for the rollover guard, not on screen.
		"booking-quarter": parseBookingQuarter(COMPANY.booking.quarter).label,
		"phone": COMPANY.phone,
		"email": COMPANY.email,
		// The named-offer layer (audit/NAMING-MEMO-2026-08-01.md). Stamped so a
		// name can never drift from site-facts.json — the SKU names in
		// `services` are a separate, unchanged set and are NOT stamped here.
		//
		// REVERSIBILITY IS THE DESIGN CONTRACT: delete `namedOffers` from
		// site-facts.json and every stamped span falls back to its SKU name, so
		// `facts:render` strips the layer out of the HTML and the build stays
		// green with SKU names only. Reading the object unguarded would have
		// thrown a TypeError instead, which would have made the layer
		// un-deletable — the opposite of what the memo promised.
		"name-audit": COMPANY.namedOffers?.audit ?? svc("audit").name,
		"name-sprint": COMPANY.namedOffers?.sprint ?? svc("sprint").name,
		"name-managed": COMPANY.namedOffers?.managed ?? svc("managed").name,
	};
}

// Every service `note` in site-facts.json, as [key, text] pairs. Notes are
// prose embedded in longer sentences (JSON-LD descriptions, list items), so
// they cannot be stamped into a data-fact span — check-facts asserts they
// appear verbatim somewhere instead, and hunts for contradicting variants.
export function serviceNotes(COMPANY) {
	return COMPANY.services
		.filter((s) => s.note)
		.map((s) => ({ key: s.key, name: s.name, note: s.note }));
}

// Split a note into clauses ("A MARCUS-class build. Four taken per year." →
// two) and keep only those that open with a number word. Prose may legitimately
// paraphrase a note's descriptive half, but a COUNT is either right or wrong —
// so only countable clauses are held to verbatim presence.
export function countableClauses(note) {
	return note
		.split(/(?:\.\s+|\s+·\s+|;\s+)/)
		.map((c) => c.trim().replace(/\.$/, ""))
		.filter((c) => c && contradictionPattern(c));
}

// A phrase like "Four taken per year" or "Four Q4 build slots remain" is a
// countable claim: same words, different number = a contradiction, not a
// variant. Returns a regex matching the phrase with ANY number word other
// than the canonical one, or null when the phrase does not start with a count.
export function contradictionPattern(phrase) {
	const trimmed = phrase.trim();
	const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

	// Digit-led claims — "100% of your audit fee credits toward…", "25% of the
	// sprint price". These were invisible to this function, which only knew
	// number WORDS, so the most-quoted number on the site (the rollover
	// percentage) had no contradiction guard at all.
	const digits = /^(\d[\d,]*%?)\b([\s\S]*)$/.exec(trimmed);
	if (digits) {
		const [, canonical, rest] = digits;
		// Same sentence, any other leading number = a contradiction.
		return new RegExp(`\\b(?!${esc(canonical)}\\b)\\d[\\d,]*%?${esc(rest)}`, "i");
	}

	const m = /^([A-Z][a-z]+)\b(.*)$/.exec(trimmed);
	if (!m) return null;
	const [, first, rest] = m;
	const canonical = NUMBER_WORDS.find((w) => w.toLowerCase() === first.toLowerCase());
	if (!canonical) return null;
	const others = NUMBER_WORDS.filter((w) => w !== canonical);
	return new RegExp(`\\b(${others.join("|")})${esc(rest)}`, "i");
}
