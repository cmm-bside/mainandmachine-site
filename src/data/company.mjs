// GENERATED from src/data/site-facts.json by scripts/render-facts.mjs —
// DO NOT EDIT. Edit the JSON, then run: npm run facts:render
// (build:static runs it automatically; check-llms.mjs fails the build if
// this file and the JSON ever disagree).
//
// Runtime-agnostic on purpose: imported by build scripts, Cloudflare Pages
// Functions, and email templates.
export const COMPANY = {
  "_meta": {
    "description": "CANONICAL BUSINESS FACTS — the single source of truth. Edit prices, timelines, and contact facts HERE and only here. company.mjs re-exports this file for every generated surface (blog templates, llms.txt, facts.json, emails, the booking Function); scripts/render-facts.mjs stamps it into the data-fact spans in committed HTML; scripts/check-facts.mjs and scripts/check-llms.mjs fail the build on any drift.",
    "schemaVersion": 1
  },
  "name": "Main & Machine",
  "_alternateName_note": "The spelled-out form, for the WebSite node's alternateName. People search \"main and machine\" as often as they type the ampersand, and an ampersand is entity-ambiguous to a parser. Display copy always uses the & form — this exists for structured data only.",
  "alternateName": "Main and Machine",
  "domain": "mainandmachine.com",
  "origin": "https://www.mainandmachine.com",
  "oneLiner": "AI consulting & implementation for small and mid-size business (5–100 employees, $1M–$50M revenue)",
  "tagline": "Human-centric AI for small and mid-size business",
  "slogan": "The machine belongs to Main Street.",
  "founder": {
    "name": "Christopher Myers",
    "title": "Founder & Chairman",
    "roles": [
      "CEO, B:Side Capital + Fund",
      "Professor of entrepreneurship, ASU W.P. Carey School of Business",
      "Author"
    ]
  },
  "team": {
    "size": "~25",
    "description": "AI-native build team under one accountable operator"
  },
  "services": [
    {
      "key": "audit",
      "name": "AI Readiness Audit",
      "price": "$3,500–$8,500",
      "priceLow": 3500,
      "priceHigh": 8500,
      "timeline": "2 to 4 weeks"
    },
    {
      "key": "sprint",
      "name": "AI Implementation Sprint",
      "price": "$12,000–$45,000",
      "priceLow": 12000,
      "priceHigh": 45000,
      "timeline": "4 to 12 weeks",
      "note": "Fixed quote in writing before work begins",
      "guarantee": "If a scoped workflow is not live in your operation within 90 days, we keep building at no charge until it is."
    },
    {
      "key": "managed",
      "name": "Managed Services",
      "price": "From $1,500/month",
      "priceLow": 1500,
      "timeline": "Ongoing",
      "note": "No lock-in · annual pays for 10 months, not 12"
    },
    {
      "key": "backoffice",
      "name": "The Full Back Office",
      "price": "From $95,000",
      "priceLow": 95000,
      "timeline": "One to two quarters",
      "note": "A MARCUS-class, multi-department build. Four taken per year."
    }
  ],
  "projectExamples": {
    "salesFollowUp": {
      "setupUSD": 2000,
      "optionalCareMonthlyUSD": 500,
      "scope": "Configuration in one existing sales system, without custom development or new integrations."
    },
    "estimateAssistant": {
      "sprintHighUSD": 20000
    },
    "fieldReportAssistant": {
      "sprintHighUSD": 25000
    },
    "privateAIWorkspace": "Readiness audit first. Implementation quoted separately.",
    "managedAutomation": "Managed Services for systems we built.",
    "paymentExamples": "By agreement, two equal payments for setup or four for a custom build. The signed proposal sets amounts and milestones. Monthly support is separate."
  },
  "_namedOffers_note": "The customer-facing NAME layer, per audit/NAMING-MEMO-2026-08-01.md. These are NOT the SKUs: the SKU names in `services` above are what appears in H3s, JSON-LD Service nodes, page titles and invoices, and they do not change. These names live in taglines and running prose only, so the layer is reversible by deleting this object and the data-fact spans that read it. check-facts.mjs fails the build if a rendered name differs from the string here.",
  "namedOffers": {
    "audit": "The Blueprint",
    "sprint": "The 90-Day Build",
    "managed": "The Service Contract"
  },
  "guarantee": "If a scoped workflow is not live in your operation within 90 days, we keep building at no charge until it is.",
  "rollover": "Your audit fee can be credited toward a sprint signed within 60 days, up to 25% of the sprint price.",
  "annualManaged": "Pay annually and the retainer runs 12 months for the price of 10; unused months are refunded if you leave.",
  "_booking_note": "The capacity quarter shown in the top utility bar (\"Booking Q4 delivery\"). STATED BY A HUMAN, never computed: capacity is a business fact, and the chip's value is that it is true, not that it is fresh. Format is \"Q<n> YYYY\" — the year is required so check-booking-quarter.mjs can compare it to the build date; only the \"Q<n>\" part is rendered, which is what the bar has always shown. Updating it is one line here plus `npm run facts:render`, then deploy.",
  "booking": {
    "quarter": "Q4 2026"
  },
  "buildSlots": {
    "remaining": 4,
    "_countedOn": "Date the count was last verified by hand (YYYY-MM-DD). facts:render stamps it into the ticker so the claim is dated, not vague; check-facts.mjs FAILS the build once it is more than 21 days old. Recount, update this date, run npm run facts:render.",
    "countedOn": "2026-07-30"
  },
  "runningCosts": "$50–$500/month illustrative planning band for tools and model usage; excludes build, internal labor, hardware, and optional Managed Services from $1,500/month. Actual usage and provider terms determine cost.",
  "delivery": "~90 days per workflow, fixed price quoted in writing before work",
  "freeOffer": "A free preliminary recommendation on one workflow, based on submitted information and reviewed by Christopher Myers within 24 hours. No call or purchase is required.",
  "audience": {
    "headcount": "5–100",
    "revenue": "$1M–$50M"
  },
  "locations": [
    "Denver, CO",
    "Phoenix, AZ"
  ],
  "_hubs_note": "The two hubs as STRUCTURED data, for the JSON-LD layer. `locations` above is the display form and is what page copy uses; this is the machine form the city pages' LocalBusiness nodes and the org's areaServed are built from, so a hub cannot be described two ways. `metro` is the Census CBSA name — the official metropolitan statistical area, not a marketing phrase. NO streetAddress, ever: we are a service-area business with no verified public address, and inventing one is both a schema.org violation and a Google Business Profile risk. See CLAUDE.md → TODO.",
  "hubs": [
    {
      "city": "Denver",
      "state": "Colorado",
      "stateCode": "CO",
      "metro": "Denver–Aurora–Lakewood, CO Metropolitan Statistical Area",
      "path": "/denver/"
    },
    {
      "city": "Phoenix",
      "state": "Arizona",
      "stateCode": "AZ",
      "metro": "Phoenix–Mesa–Chandler, AZ Metropolitan Statistical Area",
      "path": "/phoenix/"
    }
  ],
  "coverage": "Remote across the US",
  "email": "cmyers@mainandmachine.com",
  "phone": "928-363-6639",
  "phoneE164": "+1-928-363-6639",
  "phoneHref": "tel:+19283636639",
  "_blog_note": "The Ampersand is a blog hosted on this site. Soro articles are saved to a permanent archive automatically; no newsletter signup.",
  "blog": {
    "name": "The Ampersand",
    "cadence": "a few times a month",
    "platform": "Main & Machine",
    "url": "https://www.mainandmachine.com/blog/",
    "rssUrl": "https://www.mainandmachine.com/blog/rss.xml"
  },
  "_sameAs_note": "Verified official profile URLs — the sameAs arrays in every JSON-LD graph. One @id is one entity, so all ~40 hand-embedded Person blocks must carry `person` EXACTLY and IN ORDER; check-facts.mjs fails the build until they do. These moved here from PERSON_SAMEAS/ORG_SAMEAS in scripts/lib/templates.mjs so a profile list is not a second source of truth living in a template file. NEVER invent a URL: sameAs pointing at a wrong page is worse than a short list. Coverage ARTICLES (TechCrunch, Fox Business) belong in the .bio__press strips, not here — sameAs is for profile pages of the person. WSJ / NYT / MSNBC are asserted in his Inc. bio but no verifiable profile URL was found as of 2026-07-31, so those outlets stay unlinked. Still TODO when real URLs exist: GitHub org, Crunchbase.",
  "sameAs": {
    "org": [
      "https://www.linkedin.com/company/main-and-machine/",
      "https://x.com/mainandmachine"
    ],
    "person": [
      "https://www.linkedin.com/in/cmyers85/",
      "https://x.com/Chris_myers",
      "https://www.entrepreneur.com/author/christopher-myers",
      "https://search.asu.edu/profile/559969",
      "https://www.amazon.com/stores/author/B01LBGCKWM/about",
      "https://www.forbes.com/sites/chrismyers/",
      "https://www.inc.com/author/chris-myers"
    ]
  },
  "press": [
    "Forbes",
    "The Wall Street Journal",
    "The New York Times",
    "Inc.",
    "TechCrunch",
    "MSNBC",
    "Fox Business"
  ],
  "_foundingDate_note": "Set foundingDate to the real YYYY or YYYY-MM-DD and the org JSON-LD will emit it. Left null deliberately — never guess a founding date.",
  "foundingDate": null,
  "knowsAbout": [
    "AI consulting",
    "AI implementation",
    "Business process automation",
    "AI readiness assessment",
    "On-premise AI deployment",
    "Retrieval-augmented generation",
    "Small business operations",
    "Workflow automation"
  ],
  "workflowPlan": {
    "name": "24-Hour Workflow Plan",
    "path": "/plan/",
    "samplePath": "/plan/sample/",
    "price": 0,
    "priceCurrency": "USD",
    "scope": "A free preliminary recommendation on one workflow, based on the information you submit.",
    "reviewer": "Christopher Myers",
    "reviewWithinHours": 24,
    "callRequired": false,
    "purchaseRequired": false,
    "summary": "A free preliminary recommendation on one workflow, based on submitted information and reviewed by Christopher Myers within 24 hours. No call or purchase is required.",
    "paidAuditDistinction": "This preliminary recommendation is separate from the paid AI Readiness Audit, which includes deeper discovery, workflow mapping, and scoped analysis."
  }
};
