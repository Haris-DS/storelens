# Phase 2 Plan & Product Roadmap — From diagnosis to measurable sales growth

Status: **approved 2026-10-31 (owner decisions recorded in §9); Release 2.0 in progress.** Approved order: Release 2.0 (URL-only advanced features) first, Shopify app after. Approved 2.0 scope: the §5 list **plus A5 vertical check packs and A6 competitor benchmark**. Pricing: stay free, monetise through agency leads — no billing code in Phase 2. Visitor sign-in (Google/Resend): deferred; the owner signs in through the admin link for now, so B5 ships schedules, history and the in-app "what changed" diff first and the email digest/alerts turn on when an email provider exists.

---

## 0. Where we are

Phase 1 is live at `https://storelens-beige.vercel.app` on the free-tier topology (ADR-013): 41 evidence-backed checks, scored report, share links, PDF, checklist, admin panel, leads. Remaining Phase 1 sign-off items: acceptance run on 10 real stores, E2E against the live stack, a real Turnstile widget, an email provider (or Google sign-in) so visitors can sign in, and an always-on worker host (the worker currently runs on your Mac).

What a merchant gets today is a **diagnosis**. The questions they ask next — and the ones that turn a free tool into revenue for them and for us — are:

1. "What is each problem costing me?" → revenue impact
2. "What do I do first, and how exactly?" → action plan, deep links, done-for-you
3. "Did it work?" → tracking and split tests
4. "Keep watching my store." → scheduled re-audits and alerts

Phase 2+ is organised around those four questions.

## 1. Goals and KPIs

North star: **merchant-verified revenue lift** (conversion rate × AOV) attributable to fixes installed through StoreLens.

| KPI (leading indicator)                     | Target to validate                         |
| ------------------------------------------- | ------------------------------------------ |
| Activation: audit → account                 | ≥ 35% of completed audits                  |
| Engagement: findings marked done in 14 days | ≥ 3 per account                            |
| Retention: re-audit schedule enabled        | ≥ 50% of accounts                          |
| Agency: lead from full report               | ≥ 8% of unlocked reports                   |
| Monetization (if a paid tier ships, §9)     | ≥ 5% of accounts on Pro within 60 days     |
| Quality: audit success / evidence coverage  | ≥ 95% / 100% (unchanged)                   |
| Cost: LLM + API per audit                   | ≤ $0.15 standard audit, ≤ $0.60 deep audit |

Targets are hypotheses to measure, not promises; the admin panel gets a KPI tab (B7) so we see them weekly.

## 2. Principles carried over (non-negotiable)

- **Evidence or `not_detectable`.** Estimates are shown as ranges with every input and source visible; we never print a single invented number. If a merchant has not given us traffic numbers, the UI says "add your numbers to see revenue estimates" instead of guessing.
- **Deterministic first, LLM for judgment only**, structured outputs validated with zod, cached, capped and logged (PRD §7). The LLM never invents store facts, statistics or copy claims that are not supported by the page.
- **Shopify-specific and written for owners.** Theme-editor paths, app block names, settings.
- **Never edit theme code.** Fixes ship as theme app extension blocks/embeds (Phase 3, Shopify App Store rule).
- **Privacy.** Aggregates only to the LLM; order data without customer fields; tokens encrypted at rest; GDPR webhooks.

## 3. Feature catalogue

Effort is in engineering weeks for one senior engineer, including tests and docs. "Needs app" marks features that require the embedded Shopify app (Group C).

### Group A — Deeper diagnosis (URL only, no Shopify app)

| #   | Feature                                                                                                                                                                                                                                                                                                             | Merchant value                                                                   | Evidence model                                                                                                                                   | Effort |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| A1  | **Design & UX review (vision).** Per page type × device: visual hierarchy, CTA prominence/contrast, above-the-fold clarity ("5-second test"), whitespace and density, typography legibility, image quality, trust-element placement. Each item: severity, screen region, one concrete change.                       | The "designer's eye" merchants cannot buy for free; feeds split-test ideas (B2). | Vision model on the stored screenshots; every item must cite a region (becomes an evidence crop) or is dropped; `not_detectable` when uncertain. | 2.0    |
| A2  | **Copy & messaging review + variants.** Hero headline and sub-headline, primary CTA label, product title/description (benefits vs. features, specificity), shipping/returns microcopy, urgency honesty. Produces 2–3 rewrite variants per element with the rationale.                                               | Ready-to-paste copy; the most common A/B test on Shopify.                        | Variants may only use facts present on the page (prompt rule + a post-check that flags numbers/claims not found in the page text).               | 1.5    |
| A3  | **Product catalogue deep audit (top-N).** Crawl up to 25 product pages (from collections/sitemap): image count, description length, reviews present, variants/price display, missing alt text. Table + CSV. Signed-in users only; separate "deep audit" job (longer budget).                                        | Finds the long tail of broken product pages a 6-page audit cannot see.           | Deterministic from DOM captures; each row links to the page capture.                                                                             | 1.5    |
| A4  | **App & script bloat audit.** Builds on existing app detection: per-script bytes and blocking time from the capture's network metrics, apps that load on every page, duplicate review/upsell apps, "uninstall or defer" candidates.                                                                                 | Speed is the #1 lever on mobile; most stores run 10–20 apps.                     | Network metrics already recorded per page; app attribution from script hosts.                                                                    | 1.0    |
| A5  | **Vertical check packs.** Detect vertical deterministically from `/products.json` product types/tags (fashion, beauty, supplements, electronics, home, food). Packs: size guide & fit info (fashion), ingredients/usage (beauty, supplements), specs/compatibility (electronics), subscription offer (consumables). | Advice that matches the business, not generic.                                   | New rule checks with fixtures per vertical; vertical shown on the report with the signal used.                                                   | 1.5    |
| A6  | **Competitor benchmark.** Merchant adds up to 3 competitor URLs; we audit them (same pipeline) and show category scores side by side plus "they have it, you don't" findings.                                                                                                                                       | Context for priorities; strong sharing/virality hook.                            | Same evidence model; competitor reports are private to the requester.                                                                            | 1.0    |
| A7  | **Mobile deep dive.** Thumb-zone placement of primary CTAs, form field counts (newsletter, contact, cart notes), input types/autocomplete, viewport/zoom lock, sticky-bar overlap.                                                                                                                                  | Mobile is 70–80% of Shopify traffic.                                             | Deterministic from element geometry already extracted.                                                                                           | 1.0    |
| A8  | **Trust & policy content analysis.** Shipping/returns pages: are delivery times, costs and return windows stated explicitly; contact details consistency; about-page authenticity signals.                                                                                                                          | Missing policy clarity is a top abandonment reason.                              | Deterministic extraction + one LLM classification with quotes as evidence.                                                                       | 1.0    |

### Group B — From findings to action

| #   | Feature                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Merchant value                                                          | Evidence model                                                                                                                                           | Effort |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| B1  | **Revenue impact estimator.** Merchant enters monthly sessions, conversion rate, AOV, currency (or they come from the app in Group C). Each finding shows a monthly revenue range = sessions × CR × AOV × uplift range for that check. Uplift ranges live in the check definition with a cited source (Baymard, Shopify, published CRO studies) and are editable by the admin. Report gains "Total addressable: $X–$Y / month" and a sort-by-value toggle.                                                    | Turns a checklist into a business case; drives agency leads.            | Only computed from merchant- or Shopify-provided inputs; ranges and sources always displayed; stored per store (`StoreMetrics`). No inputs → no numbers. | 1.5    |
| B2  | **Experiment backlog (split-test planner).** From failing findings + A1/A2 output, generate test hypotheses: "If we [change], then [metric] improves because [reason]", control vs. variant description, primary metric, ICE score, **sample size and duration** (two-proportion test; inputs: baseline CR, minimum detectable effect, α 0.05, power 0.8, daily sessions to the tested page), guardrail metrics. Export to CSV / copy as a brief for Shoplift/Intelligems/Convert; later runs natively in D2. | Merchants and agencies run tests blind today.                           | Hypotheses link to findings (evidence); statistics are deterministic formulas with the inputs shown; copy variants come from A2.                         | 1.5    |
| B3  | **30/60/90-day action plan.** Groups findings into three sprints by value/effort with owner (merchant vs. developer vs. agency) and hours estimate per item; PDF section and checklist view.                                                                                                                                                                                                                                                                                                                  | "Where do I start" answered.                                            | Deterministic from priority, effort and B1 values.                                                                                                       | 0.5    |
| B4  | **Theme editor deep links.** We already detect the `myshopify` handle; each fix step gets an "Open in theme editor" link (`admin.shopify.com/store/<handle>/themes/current/editor?template=product…`) and, where applicable, the app-store search for the recommended app category.                                                                                                                                                                                                                           | Cuts implementation friction to one click.                              | Links only when the handle is known; otherwise the step shows the path.                                                                                  | 0.5    |
| B5  | **Scheduled re-audits, history and alerts.** Weekly/monthly re-audit per store (signed-in), score history chart, "what changed" diff between two audits (new/fixed/regressed findings), email digest and regression alerts.                                                                                                                                                                                                                                                                                   | Retention loop; catches theme updates and app installs breaking things. | Diff is computed from stored findings; digest uses the same renderer as the report.                                                                      | 1.5    |
| B6  | **Done-for-you scoping.** The agency CTA pre-fills the lead with the selected findings, B3 sprint and hours estimate; admin can send a scoped proposal (PDF) from the admin panel.                                                                                                                                                                                                                                                                                                                            | Higher lead quality; faster close.                                      | Uses existing Lead model + B3 output.                                                                                                                    | 1.0    |
| B7  | **KPI dashboard (admin).** Activation, engagement, retention, lead rate, cost per audit, LLM spend, audit success — §1 made visible.                                                                                                                                                                                                                                                                                                                                                                          | We manage what we measure.                                              | Aggregates over existing tables.                                                                                                                         | 0.5    |

### Group C — Real store data (embedded Shopify app; PRD Phase 2)

| #   | Feature                                                                                                                                                                                                                                                           | Merchant value                                            | Notes / constraints                                                                                                                                                                                                                                                                         | Effort |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| C1  | **Embedded app shell.** Shopify CLI app, Polaris + App Bridge, OAuth, session storage, Billing API plans, mandatory GDPR webhooks, uninstall cleanup, token encryption.                                                                                           | Required for everything below; App Store distribution.    | Scopes `read_products`, `read_orders`, `read_themes`. Orders need **protected customer data** approval in the Partner Dashboard even though we read totals and line items only; orders older than 60 days need `read_all_orders` (PRD asks for 90 days) — **both need your go-ahead** (§9). | 3.0    |
| C2  | **Order analytics.** AOV, median, order-value distribution, **free-shipping threshold optimizer** (where a threshold would move the most orders up), co-purchase pairs → bundle suggestions with real attach rates, repeat-purchase rate, discount usage/leakage. | The AOV levers become data-backed, store-specific advice. | Aggregations only; no customer fields stored; recomputed nightly.                                                                                                                                                                                                                           | 2.0    |
| C3  | **Catalogue & theme via Admin API.** Product data for A3 without crawling; `read_themes` to read settings and detect "feature exists in your theme but is turned off" (sticky ATC, cart drawer, FS bar) → exact setting path.                                     | Most precise fix steps possible.                          | Theme JSON parsing per OS 2.0 theme; fall back to crawl-based detection.                                                                                                                                                                                                                    | 1.5    |
| C4  | **Funnel data.** Shopify does not expose store analytics reliably via API; options: merchant connects GA4 (Data API) or our Web Pixel (D2) records page → ATC → checkout → purchase.                                                                              | Real CR per device/page; feeds B1/B2 with actuals.        | Decide GA4 vs. own pixel (§9).                                                                                                                                                                                                                                                              | 1.5    |
| C5  | **Revenue-ranked priorities (PRD).** B1 switches from merchant inputs to real sessions/CR/AOV; ranges narrow accordingly, assumptions still shown.                                                                                                                | The PRD differentiator.                                   | Pure reuse of B1 with a data source flag.                                                                                                                                                                                                                                                   | 0.5    |
| C6  | **Weekly digest from real data.** Extends B5 with AOV/CR trend and "fixes installed this week".                                                                                                                                                                   | Habit loop.                                               | Needs email provider.                                                                                                                                                                                                                                                                       | 0.5    |

### Group D — Experimentation and one-click fixes (PRD Phase 3 + split testing)

| #   | Feature                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Merchant value                                      | Notes / constraints                                                                                                                                                                                                          | Effort |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| D1  | **Theme app extension blocks (PRD).** Sticky ATC, free-shipping progress bar, trust badges row, delivery estimate, frequently-bought-together (from C2 pairs), volume-discount table. "Enable fix" deep-links to the theme editor with the block pre-selected; `FixInstall` recorded.                                                                                                                                                                                                                                                                          | One-click fixes.                                    | App blocks/embeds only; each block has its own settings schema and Liquid/JS; performance budget per block (< 15 KB JS).                                                                                                     | 4.0    |
| D2  | **Split-testing engine.** Server-side experiment config (variants, traffic split, targeting by page type/device); storefront app embed assigns a sticky bucket (first-party cookie), applies variants (our blocks on/off or settings, DOM text swaps for copy variants from A2); **Shopify Web Pixel** records `page_viewed`, `product_added_to_cart`, `checkout_completed` with the bucket; stats service computes two-proportion test + Bayesian probability-to-beat, SRM check, required sample size and minimum run time; results page with honest status. | Merchants can prove what works without extra tools. | Events stored as daily aggregates per variant (no PII); results flagged "not significant" until thresholds pass; one experiment per page type at a time; respects consent (pixel runs under Shopify's customer-privacy API). | 5.0    |
| D3  | **Before/after tracking (PRD).** For fixes installed without a test: 14 days before vs. after on CR/AOV with the "not a controlled experiment" note.                                                                                                                                                                                                                                                                                                                                                                                                           | Closes the loop for simple fixes.                   | Uses C2/C4 data.                                                                                                                                                                                                             | 1.0    |

### Group E — Agency growth (PRD Phase 4 + additions)

| #   | Feature                                                                                                         | Effort |
| --- | --------------------------------------------------------------------------------------------------------------- | ------ |
| E1  | Organisations, members, roles; stores grouped per client                                                        | 1.5    |
| E2  | White-label report & PDF (logo, colours, agency CTA, custom domain for share links)                             | 1.0    |
| E3  | Bulk prospecting: CSV of URLs → audits → ranked list of worst scores with one-click outreach PDF                | 1.0    |
| E4  | Proposal generator: selected findings + B3 plan + agency rates → PDF/email (extends B6)                         | 1.0    |
| E5  | Client portal + alerts: client-facing dashboard, Slack/webhook/CRM (HubSpot) push for new leads and regressions | 1.5    |

## 4. Prioritisation (RICE-lite)

Reach = share of merchants who benefit, Impact = effect on merchant revenue or our KPIs (1–3), Confidence (0.5–1), Effort in weeks. Score = R × I × C / E.

| Feature                       | Reach | Impact | Conf. | Effort | Score | Release |
| ----------------------------- | ----- | ------ | ----- | ------ | ----- | ------- |
| B1 Revenue estimator          | 1.0   | 3      | 0.8   | 1.5    | 1.60  | 2.0     |
| B4 Theme editor deep links    | 0.9   | 2      | 1.0   | 0.5    | 3.60  | 2.0     |
| B3 30/60/90 plan              | 1.0   | 2      | 0.9   | 0.5    | 3.60  | 2.0     |
| A2 Copy review + variants     | 1.0   | 3      | 0.7   | 1.5    | 1.40  | 2.0     |
| A1 Design & UX review         | 1.0   | 3      | 0.6   | 2.0    | 0.90  | 2.0     |
| B2 Experiment backlog         | 0.7   | 3      | 0.7   | 1.5    | 0.98  | 2.0     |
| A4 App bloat audit            | 0.9   | 2      | 0.9   | 1.0    | 1.62  | 2.0     |
| B5 Re-audits, history, alerts | 0.8   | 2      | 0.8   | 1.5    | 0.85  | 2.0     |
| B7 KPI dashboard              | —     | ops    | 1.0   | 0.5    | —     | 2.0     |
| A3 Product deep audit         | 0.6   | 2      | 0.9   | 1.5    | 0.72  | 2.0     |
| A5 Vertical packs             | 0.7   | 2      | 0.7   | 1.5    | 0.65  | 2.1     |
| A6 Competitor benchmark       | 0.5   | 2      | 0.8   | 1.0    | 0.80  | 2.1     |
| A7 Mobile deep dive           | 0.9   | 1      | 0.9   | 1.0    | 0.81  | 2.1     |
| A8 Trust & policy analysis    | 0.8   | 1      | 0.8   | 1.0    | 0.64  | 2.1     |
| B6 Done-for-you scoping       | 0.3   | 3      | 0.8   | 1.0    | 0.72  | 2.1     |
| C1–C6 Shopify app + real data | 0.6   | 3      | 0.7   | 9.0    | 0.14  | 2.1     |
| D1 App blocks                 | 0.6   | 3      | 0.7   | 4.0    | 0.32  | 3.0     |
| D2 Split-testing engine       | 0.4   | 3      | 0.6   | 5.0    | 0.14  | 3.0     |
| D3 Before/after               | 0.6   | 2      | 0.7   | 1.0    | 0.84  | 3.0     |
| E1–E5 Agency                  | 0.1   | 3      | 0.8   | 6.0    | 0.04  | 4.0     |

Low scores for C and D do not mean low value — they are the moat — but they carry external gates (Partner account, protected-data approval, App Store review) and depend on the app shell, so they come after the URL-only features that ship value to every visitor immediately and raise activation/lead KPIs while the app is in review.

## 5. Recommended release plan

| Release                         | Content                                               | Calendar (1 engineer) | External gates                                                    |
| ------------------------------- | ----------------------------------------------------- | --------------------- | ----------------------------------------------------------------- |
| **2.0 Advanced URL audit**      | B1 B3 B4 A2 A1 A4 B2 B5 A3 B7 + A5 A6 (owner request) | ~6 weeks              | Email provider or Google sign-in (B5 digests); always-on worker   |
| **2.1 Shopify app + real data** | C1 C2 C3 C5 C6 (+ C4 decision), A7 A8 B6 in parallel  | ~7 weeks              | Partner account, scopes/protected data approval, App Store review |
| **3.0 Fix & test**              | D1 D2 D3                                              | ~9 weeks              | App Store review of the extension; pixel privacy settings         |
| **4.0 Agency**                  | E1–E5                                                 | ~5 weeks              | Payment provider for agency plans                                 |

Each release ends deployable; features ship behind flags as they land (`FEATURE_*` env) so the live site is never blocked on a whole release.

## 6. Release 2.0 — implementation plan

### 6.1 Data model (one migration, `20261101_phase2_insights`)

- `StoreMetrics` — `storeId` (unique), `monthlySessions`, `conversionRate`, `aov`, `currency`, `source` (`manual` | `shopify`), `updatedByUserId`, timestamps. Inputs for B1/B2.
- `Insight` — `auditId`, `pageId?`, `kind` (`design` | `copy` | `app_bloat` | `trust`), `severity`, `title`, `body` (zod-validated JSON per kind: region, suggestion, variants[]), `evidence` (crop StoredImage + selector/quote), `checkId?`. One table for A1/A2/A4/A8 so the report can render them uniformly.
- `Experiment` — `storeId`, `auditId`, `findingId?`, `hypothesis`, `variants` JSON, `primaryMetric`, `ice` JSON, `sampleSize`, `estimatedDays`, `status` (`idea` | `planned` | `running` | `done` | `dropped`), `externalTool?`, timestamps. B2 (D2 later adds assignment/results tables).
- `AuditSchedule` — `storeId` (unique), `userId`, `cadence` (`weekly` | `monthly`), `nextRunAt`, `lastAuditId?`, `alertOnRegression`, `digestEmail`. B5.
- `CheckDefinition` gains `upliftLow`, `upliftHigh` (relative, nullable), `upliftSource` (URL + note), `ownerType` (`merchant` | `developer`), `hoursEstimate`. B1/B3; synced from code like the rest.
- `Audit` gains `kind` (`standard` | `deep`) and `parentAuditId?` (deep audit spawned from a standard one). A3.
- `Finding` gains `revenueLowCents`, `revenueHighCents` (nullable, computed at report time and cached). B1.

### 6.2 Shared package (`packages/shared`)

- zod schemas: `StoreMetricsInput`, `InsightBody` (discriminated union by kind), `ExperimentPlan`, `ScheduleInput`, `AuditDiff`.
- `revenue.ts`: `estimateFindingRevenue(metrics, check)` → range; `estimateTotal(findings)`.
- `stats.ts`: `sampleSizePerVariant({ baselineRate, mde, alpha, power })`, `estimatedDays({ sampleSize, variants, dailyTraffic })`, two-proportion z-test (used by B2 now, D2 later). Pure functions with unit tests against known tables.
- `diff.ts`: `diffAudits(prev, next)` → new / fixed / regressed / unchanged findings.

### 6.3 Worker (`apps/worker`)

- `pipeline/steps/insights/design-review.ts` (A1): one vision call per page type × device on the stored above-the-fold screenshot (max 10 calls), `zodOutputFormat(DesignReviewSchema)`; items without a region are discarded; regions become evidence crops with the existing cropper.
- `pipeline/steps/insights/copy-review.ts` (A2): one fast-model call per page type with extracted copy (headline, CTA labels, description); post-validation rejects variants containing digits/claims absent from the page text; drops to `not_detectable` on failure.
- `pipeline/steps/insights/app-bloat.ts` (A4): deterministic; joins `detectedApps` with per-request metrics (already captured) → bytes, blocking time, pages affected.
- `pipeline/steps/experiments.ts` (B2): deterministic hypothesis builder from failed findings + insights; sample size from `stats.ts` when `StoreMetrics` exists.
- `jobs/deep-audit.ts` (A3): new queue `deep_audit`, budget 8 minutes, 25 product URLs from collections/sitemap, reuses capture + a product-page check subset; writes `Audit(kind=deep)` + per-product rows in `AuditPage` with `pageType=product`.
- `jobs/schedule.ts` (B5): repeatable job every 15 minutes enqueues due `AuditSchedule`s; on completion computes `diffAudits` and sends digest/alert.
- LLM budget: `LLM_MAX_COST_CENTS_PER_AUDIT` default raised 10 → 25 for standard audits; design review disabled automatically when the cap is reached.

### 6.4 Web (`apps/web`)

- Report: "Design & copy review" section (Insight cards with crop + suggestion + copy variants with copy-to-clipboard), "Experiments" tab (B2 table, CSV export, brief copy), "Action plan" (B3), revenue column + "sort by value" + "Total addressable" (B1), "Open in theme editor" on steps (B4), "App performance" card (A4).
- Store settings: metrics form (B1) with inline help on where to find sessions/CR/AOV in Shopify Analytics; schedule toggle (B5).
- Dashboard: score history chart and "what changed" since last audit (B5); "Run deep audit" (A3, signed-in).
- Admin: KPI tab (B7); uplift ranges editor with source URL (B1, admin only; code defaults re-sync on deploy but admin overrides win).
- Email: digest + regression alert templates (B5) — requires Resend (or Supabase SMTP) in place.

### 6.5 Tests and CI

- Unit: `revenue.ts`, `stats.ts` (against published sample-size tables), `diff.ts`, every new rule check with pass/fail fixtures, insight zod schemas with malformed LLM outputs.
- Integration (worker, no network): design/copy review with the mock provider returning fixture outputs; app-bloat from saved captures; deep audit against the fixture store.
- E2E: metrics form → revenue column appears; experiment CSV export; schedule toggle.
- CI unchanged (lint, typecheck, test, catalog drift, E2E).

### 6.6 Order of work (one branch and PR each)

| #   | Branch                       | Content                                                                               | Est. |
| --- | ---------------------------- | ------------------------------------------------------------------------------------- | ---- |
| 1   | `feat/phase2-schema`         | Migration + Prisma models + shared schemas; check definitions gain uplift/owner/hours | 2 d  |
| 2   | `feat/revenue-estimator`     | B1 shared math, metrics form, report column, totals, admin uplift editor              | 4 d  |
| 3   | `feat/action-plan-deeplinks` | B3 + B4                                                                               | 3 d  |
| 4   | `feat/copy-review`           | A2 worker step + report section + tests                                               | 4 d  |
| 5   | `feat/design-review`         | A1 vision step + crops + report cards                                                 | 5 d  |
| 6   | `feat/app-bloat`             | A4 step + card                                                                        | 3 d  |
| 7   | `feat/experiment-backlog`    | B2 stats + planner + tab + CSV                                                        | 4 d  |
| 8   | `feat/schedules-history`     | B5 schedule job, diff, history chart; digest/alert emails behind the email flag       | 5 d  |
| 9   | `feat/deep-audit`            | A3 queue + job + UI                                                                   | 4 d  |
| 10  | `feat/vertical-packs`        | A5 vertical detection + check packs with fixtures                                     | 4 d  |
| 11  | `feat/competitor-benchmark`  | A6 competitor audits + comparison view                                                | 3 d  |
| 12  | `feat/admin-kpis`            | B7                                                                                    | 2 d  |
| 13  | `docs/phase2-wrap`           | README, DEPLOY, ADRs (-014 insights model, -015 revenue estimation policy), catalog   | 1 d  |

Deviations so far: `Finding.estimatedRevenueImpact` (already in the Phase 1 schema) is kept for the Shopify-data phase; Release 2.0 computes estimates at report time from the current metrics instead of persisting them, so changing the inputs never requires a re-run. Estimates are visible to the owner and admins only (ADR-015 §6); a share-link/PDF opt-in is a follow-up. Deep-audit product rows live in a dedicated `ProductAuditRow` table rather than `AuditPage` (whose unique key is one page per type and device).

Branch names carry the repository's configured `cursor/` prefix (e.g. `cursor/feat-phase2-schema`); each lands through a GitHub PR (ADR-011).

### 6.7 Environment additions

`FEATURE_DESIGN_REVIEW`, `FEATURE_DEEP_AUDIT`, `FEATURE_SCHEDULES` (flags, default on in development), `DEEP_AUDIT_MAX_PRODUCTS=25`, `SCHEDULE_TICK_MINUTES=15`. All documented in `.env.example` as they land.

## 7. Release 2.1 outline — decisions to pre-approve

- **App framework**: Shopify CLI app template (Remix) as a separate `apps/shopify` workspace sharing `packages/*`, or embed Polaris pages into the existing Next app. Recommendation: separate `apps/shopify` on the official template (fastest path through review; Next stays the public site).
- **Scopes**: `read_products`, `read_themes`, `read_orders` (+ protected customer data request, Level 1, no customer fields) and `read_all_orders` for 90-day history — or accept 60 days and skip `read_all_orders`.
- **Funnel data (C4)**: GA4 connection vs. own Web Pixel; recommendation: own pixel (needed for D2 anyway), GA4 optional later.
- **Billing**: Shopify Billing API for app plans; the public site's Pro tier (if any) through Paddle/Lemon Squeezy — or app-only monetisation.

## 8. Dependencies and risks

| Risk / dependency                                                                | Mitigation                                                                                                        |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| No email provider: visitors cannot sign in; B5 digests impossible                | Google sign-in now (needs a Google OAuth client); Resend as Supabase SMTP once a domain exists                    |
| Worker runs on a laptop                                                          | Schedules (B5) need an always-on host: GitHub Actions runner job, or a $5–7 container plan once the budget exists |
| LLM cost creep with A1/A2                                                        | Per-audit cap, cache by content hash, design review on above-the-fold only, Haiku for copy                        |
| Revenue estimates perceived as promises                                          | Ranges only, sources shown, "estimate" label everywhere, admin-editable, legal note in terms                      |
| Copy variants inventing claims                                                   | Prompt rules + deterministic post-check against page text; variants failing the check are dropped                 |
| Shopify review (2.1, 3.0): scopes, protected data, performance budget of blocks  | Minimal scopes, aggregate-only storage, Lighthouse budget per block, privacy policy updated before submission     |
| Free-tier limits (Supabase pause after 7 idle days, Upstash 500k commands/month) | Schedules keep the project active; move to paid tiers when revenue justifies it (ADR-013)                         |

## 9. Owner decisions

| #   | Decision                | Outcome (2026-10-31)                                                                                                                    |
| --- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Release order           | **Release 2.0 (URL-only) first**, Shopify app after.                                                                                    |
| 2   | Release 2.0 scope       | **Approved as listed plus A5 vertical check packs and A6 competitor benchmark.**                                                        |
| 3   | Visitor sign-in         | **Deferred.** Owner uses the admin sign-in link; Google OAuth / Resend SMTP when needed (B5 emails stay behind a flag until then).      |
| 4   | Pricing                 | **Free; monetise through agency leads.** No billing code in Phase 2.                                                                    |
| 5   | Shopify Partner account | Open — needed before Release 2.1 (owner, scopes `read_orders` + protected customer data, `read_all_orders` for 90 days).                |
| 6   | Always-on worker        | Open — the worker runs on the owner's Mac; GitHub Actions runner or a small paid container plan before schedules (B5) can be relied on. |

## 10. Acceptance criteria — Release 2.0

- Revenue ranges appear only when metrics exist; every range shows inputs and source; totals reconcile with the per-finding sum.
- Design/copy insights each have an evidence crop or quote; zero insights without evidence in a 10-store acceptance run; copy variants contain no claims absent from the page.
- Experiment plans show sample size and duration that match the reference calculator within 1%.
- Scheduled re-audit runs on time, the diff lists new/fixed/regressed findings correctly on a fixture store with a planted change, and the digest email renders.
- Standard audit still < 3 minutes and ≤ $0.15; deep audit < 8 minutes and ≤ $0.60 (cost logged).
- Lint, typecheck, unit/integration/E2E green; catalog regenerated; README/.env.example/DEPLOY updated.
