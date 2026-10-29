# StoreLens — Product Requirements Document

> This document is the source of truth for the project. Project name: **StoreLens**.

## 0. Your role and how to work

You are acting as a senior full-stack engineer working under a Project Manager and a Solution Architect. This document is the source of truth. Follow these working rules:

- Build in phases. Only build Phase 1 until I explicitly say "start Phase 2". Each phase must end in a working, deployable state.
- Plan before coding. At the start of each phase, write a short implementation plan (files, packages, migrations, order of work) and wait for my approval.
- No fake data in product code. No hard-coded mock findings, fake scores or placeholder audit results. Seed data is allowed only in `/scripts/seed` and tests.
- Type safety everywhere. TypeScript strict mode. Every external input (HTTP body, LLM output, crawler output, Shopify API response) is validated with zod.
- Small, reviewable commits. One feature per commit with a clear message. Code goes through GitHub PRs.
- Ask, don't assume, when a requirement here is ambiguous or conflicts with a platform limitation (especially Shopify app review rules).
- Keep `README.md` and `.env.example` updated whenever you add a service or env variable.

## 1. Product summary

A merchant enters their store URL. The platform crawls the store, audits it for conversion rate (CR) and average order value (AOV) problems, and returns a prioritized report. Every finding comes with why it matters, the evidence, and step-by-step fix instructions written for a non-developer Shopify merchant.

Later phases connect to the store's real data (Shopify app) to rank fixes by estimated revenue impact, then let merchants install the fix in one click via theme app blocks, and track before/after results.

### Differentiation (do not lose sight of this)

Free URL-audit tools already exist. We win on:

- Evidence-based findings only — every finding has proof (selector, screenshot crop, metric). Anything we can't verify is marked `not_detectable`, never guessed.
- Shopify-specific fix steps (theme editor paths, app block names, settings), not generic advice.
- Revenue-ranked priorities using real store data (Phase 2).
- One-click fixes via theme app extensions (Phase 3).
- Done-for-you upsell — every report has a "Have our team implement this" CTA that creates a lead for the agency.

### Target users

- DIY store owners (small/medium Shopify stores) — follow steps themselves.
- Growing brands — want fixes implemented → agency lead.
- Agency/internal team (Phase 4) — white-label reports for client pitches.

## 2. Architecture

### 2.1 Stack

| Layer            | Choice                                                                                                                                                                                                                                            | Notes                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Monorepo         | pnpm workspaces + Turborepo                                                                                                                                                                                                                       |                                                                                                                                                                          |
| Web app          | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui                                                                                                                                                                                          | Deploy on Vercel                                                                                                                                                         |
| Worker           | Node.js service with Playwright + BullMQ                                                                                                                                                                                                          | Deploy on Railway or Fly.io. Crawling cannot run in Vercel serverless functions (time + browser limits).                                                                 |
| Queue            | Redis (Upstash or Railway Redis) + BullMQ                                                                                                                                                                                                         |                                                                                                                                                                          |
| Database         | PostgreSQL (Supabase or Neon) + Prisma                                                                                                                                                                                                            |                                                                                                                                                                          |
| File storage     | Supabase Storage or Cloudflare R2                                                                                                                                                                                                                 | Screenshots, PDFs                                                                                                                                                        |
| Auth             | Supabase Auth or Clerk (pick one, justify in plan)                                                                                                                                                                                                | Email magic link + Google                                                                                                                                                |
| LLM              | Anthropic Claude API via `@anthropic-ai/sdk`                                                                                                                                                                                                      | Model from env `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`; check https://docs.claude.com/en/docs/about-claude/models for current names). Use vision for screenshots. |
| Performance data | Google PageSpeed Insights API                                                                                                                                                                                                                     | Lighthouse + CrUX field data                                                                                                                                             |
| Email            | Resend                                                                                                                                                                                                                                            | Report ready, lead notifications                                                                                                                                         |
| PDF              | Playwright `page.pdf()` rendering the report page                                                                                                                                                                                                 |                                                                                                                                                                          |
| Payments         | Paddle or Lemon Squeezy for the web app (merchant of record, works for a Pakistan-based business; Stripe is not directly available in Pakistan without a foreign entity). Shopify Billing API for the Shopify app (mandatory for App Store apps). |                                                                                                                                                                          |
| Monitoring       | Sentry + structured logs (pino)                                                                                                                                                                                                                   |                                                                                                                                                                          |

### 2.2 Repo structure

```
/apps
  /web            Next.js app (marketing site, audit form, report, dashboard, admin)
  /worker         Crawl + analysis pipeline (BullMQ consumers)
  /shopify-app    Phase 2: embedded Shopify app (Shopify CLI, React Router/Remix template)
/packages
  /db             Prisma schema, client, migrations
  /checks         CRO check library (deterministic rules + LLM check definitions)
  /shared         zod schemas, types, constants, scoring
  /ui             Shared React components (report cards, score rings)
  /extensions     Phase 3: Shopify theme app extension blocks
/docs             PRD.md (this file), ADRs, check catalog
/scripts          seed, one-off scripts
```

### 2.3 Audit pipeline (worker)

Each step is a BullMQ job step with status written to DB so the UI can show live progress.

1. Validate & normalize URL. SSRF protection: resolve DNS and block private/loopback/link-local IP ranges; only http/https; max redirects 5.
2. Detect platform. Shopify signals: `window.Shopify`, `cdn.shopify.com` assets, `/products.json`, `/cart.js`. Also detect: password page (stop with a clear message), bot protection/captcha (stop gracefully), theme name, installed app scripts (reviews, upsell, bundles apps by known script domains).
3. Discover pages. Homepage → one collection page → one product page (pick a bestseller-looking product from `/products.json` or the homepage) → cart. For Shopify, add a product to cart via `POST /cart/add.js` inside the Playwright session, then open the cart page and cart drawer.
4. Capture for each page, on mobile (390×844) and desktop (1440×900): full-page screenshot, above-the-fold screenshot, rendered DOM snapshot, console errors, page weight. Respect a crawl budget: max 6 pages, max 90 seconds total, 1 request/sec.
5. Performance: call PageSpeed Insights (mobile + desktop) for homepage and PDP.
6. Run deterministic checks from `/packages/checks` against DOM + metadata.
7. Run LLM checks (vision + DOM excerpt) only for subjective items deterministic rules can't judge (value proposition clarity, visual hierarchy, image quality, copy). Strict JSON output validated with zod; retry once on invalid output; otherwise mark check `not_detectable`.
8. Score & prioritize (see §4).
9. Generate fix guides — use the stored template for each check; the LLM may only personalize wording with store-specific details (product name, theme name). It must not invent new steps.
10. Persist findings, render report, send "report ready" email.

Cost & reliability targets: an audit completes in < 3 minutes, costs < $0.15 in LLM + API spend, and is cached per URL for 24h (re-run allowed for logged-in users).

## 3. Data model (Prisma, starting point — refine in plan)

- **User** — id, email, name, role (user | admin), createdAt
- **Organization** — id, name, ownerId, plan, white-label settings (Phase 4)
- **Store** — id, orgId, url, domain, platform, shopifyShopDomain (nullable), themeName, detectedApps (json), currency
- **Audit** — id, storeId, status (queued|crawling|analyzing|scoring|done|failed), progress (0–100), errorCode, overallScore, categoryScores (json), shareToken, isPublic, costCents, createdAt
- **AuditPage** — id, auditId, pageType (home|collection|product|cart|cart_drawer), url, device, screenshotUrls, metrics (json)
- **CheckDefinition** — id (e.g. `pdp.sticky_atc`), category, pageType, method (rule|llm|hybrid), defaultImpact, defaultEffort, fixGuideTemplate, appliesTo (platforms), version
- **Finding** — id, auditId, checkId, status (pass|fail|warning|not_detectable), impact, effort, confidence, priorityScore, evidence (json: selector, screenshot crop, metric, note), personalizedTitle, personalizedSteps (json), estimatedRevenueImpact (Phase 2, nullable)
- **FindingProgress** — findingId, userId, state (todo|in_progress|done|ignored), updatedAt (merchant checklist)
- **Lead** — id, auditId, name, email, phone/WhatsApp, budget range, message, status, createdAt
- **Subscription** — orgId, provider, plan, status, periodEnd
- Phase 2+: ShopifySession, StoreMetricsSnapshot (CR, AOV, sessions, funnel), FixInstall (which app block enabled, when), ExperimentResult (before/after windows)

## 4. Scoring & prioritization

- Each finding: impact 1–5, effort 1–5, confidence 0–1.
- `priorityScore = (impact × confidence) / effort`, sorted descending.
- Category scores (0–100): Speed, Trust, Product Page, Navigation & Discovery, Cart & Checkout, AOV Levers, Mobile UX. Weighted pass rate within the category; `not_detectable` excluded from denominator.
- Overall score = weighted average of categories (weights in `/packages/shared/scoring.ts`, editable).
- Report top section: "Top 5 quick wins" (high priority, effort ≤ 2) and "Biggest AOV opportunities."
- Phase 2: replace impact with an estimated monthly revenue range from real data, shown as a range with assumptions visible, never a single guaranteed number.

## 5. Check catalog (v1 — implement in `/packages/checks`)

Each check = id, category, pageType, method, pass/fail logic, evidence captured, fix-guide template with Shopify steps. Start with these; build the library so adding a check is one file.

### Global / Speed / Trust

- `global.lcp_mobile` — mobile LCP from PSI (good < 2.5s)
- `global.cls` — CLS < 0.1
- `global.page_weight` — flag heavy pages and too many third-party app scripts
- `global.announcement_bar` — exists and communicates an offer/free-shipping threshold
- `global.search_visible` — search visible in header on mobile
- `global.policies_linked` — shipping, returns, privacy, contact linked in footer
- `global.contact_reachability` — email/phone/chat present
- `global.reviews_app` — a reviews app or review markup detected sitewide
- `global.broken_console` — JS errors on key pages
- `global.tap_targets` — mobile tap targets ≥ 44px for primary actions

### Homepage

- `home.value_prop_above_fold` (LLM) — clear what/for whom/why in first screen
- `home.primary_cta` — visible CTA above the fold
- `home.social_proof` — reviews, ratings, press, UGC
- `home.bestsellers` — product grid with prices on homepage

### Collection

- `collection.filters_sort` — filters and sort available
- `collection.price_visible` — price + compare-at on cards
- `collection.quick_add` — quick add / quick view
- `collection.badges` — sale/bestseller/new badges

### Product page (highest weight)

- `pdp.atc_above_fold_mobile`
- `pdp.sticky_atc` — sticky add-to-cart on mobile
- `pdp.image_count` — ≥ 4 images, zoom, ideally video
- `pdp.reviews_near_title` — star rating near title
- `pdp.price_clarity` — price, compare-at, savings shown
- `pdp.shipping_returns_near_atc` — shipping/returns info near ATC
- `pdp.delivery_estimate`
- `pdp.express_payments` — Shop Pay / dynamic checkout buttons
- `pdp.trust_badges` — guarantee, secure payment
- `pdp.description_structure` (LLM) — scannable benefits, not a wall of text
- `pdp.variant_ux` — swatches vs dropdowns, sold-out variant handling
- `pdp.cross_sell` — "pairs well with" / complementary products
- `pdp.bundle_or_volume_discount` — bundles or quantity breaks (AOV)
- `pdp.urgency_honest` — stock/time urgency present and not fake (flag fake countdowns as a trust risk)

### Cart / Checkout entry

- `cart.type` — drawer vs page; drawer opens on add
- `cart.free_shipping_bar` — progress bar toward threshold (AOV)
- `cart.upsell` — in-cart upsell/cross-sell (AOV)
- `cart.express_checkout` — express buttons in cart
- `cart.totals_clarity` — shipping/tax expectations stated before checkout
- `cart.discount_field_placement` — discount field not pulling users away

### AOV levers (store-level)

- `aov.free_shipping_threshold` — exists; Phase 2: recommend threshold ≈ 15–30% above current median order value using real order distribution
- `aov.post_purchase_upsell` — post-purchase offer app detected
- `aov.gift_options` — gift wrap/notes where relevant

Fix guide templates must include: what to change, why, step-by-step in Shopify admin/theme editor, a free/no-app option, an app option (category only, no paid endorsements), and how to measure success.

## 6. Phases & scope

### Phase 1 — MVP: URL audit + report (target 4–6 weeks)

- Landing page with URL input → audit starts without signup.
- Live progress screen (polling or SSE) with step names.
- Report gating: show overall score, category scores and top 3 findings free; full report + PDF after email capture (creates account via magic link).
- Report page: scores, Top 5 quick wins, AOV opportunities, full findings grouped by category, each with evidence (screenshot crop with highlighted area) and expandable fix steps.
- Merchant checklist: mark findings done/ignored; progress bar.
- Shareable read-only link (`/r/[shareToken]`) and PDF export.
- "Get this done for you" CTA → Lead form → email notification to admin.
- Admin panel: audits list, leads list, failed audits with error codes, cost per audit.
- Supports Shopify fully; for non-Shopify sites run only platform-agnostic checks and clearly label the report "Limited audit".
- Rate limiting: 3 anonymous audits per IP per day; captcha (Cloudflare Turnstile) on the form.

#### Phase 1 acceptance criteria

- Auditing 10 real Shopify stores of different themes succeeds ≥ 9/10 with no unhandled errors.
- No finding without evidence; unverifiable checks show `not_detectable`.
- Report renders well on mobile.
- Full audit < 3 minutes; LLM cost logged per audit.

### Phase 2 — Shopify app + real data

- Embedded Shopify app (Shopify CLI template, Polaris UI, App Bridge). Minimal scopes: `read_products`, `read_orders`, `read_themes` (+ `read_reports` / analytics access if available for the store's plan — verify in docs and ask me before adding scopes).
- Pull 90 days of orders → AOV, median order value, order value distribution, top product co-purchase pairs (bundle suggestions), repeat rate.
- Revenue-impact estimates per finding (ranges + assumptions shown).
- Shopify Billing API plans; GDPR mandatory webhooks (`customers/data_request`, `customers/redact`, `shop/redact`); uninstall webhook cleans data.
- Weekly re-audit + email digest.

### Phase 3 — One-click fixes

- Theme app extension with app blocks/embeds: sticky ATC, free-shipping progress bar, trust badges row, delivery estimate, "frequently bought together", volume-discount table.
- Never edit merchant theme code directly; use app blocks/embeds only (App Store requirement and safer).
- From a finding: "Enable fix" → deep link to theme editor with the block → mark FixInstall.
- Before/after tracking: compare CR and AOV for 14 days before vs after install; show with a clear "not a controlled experiment" note.

### Phase 4 — Agency mode

- Organizations with multiple stores, team members, white-label PDF (logo, colors, agency CTA), bulk audits from a CSV of URLs for prospecting.

## 7. LLM rules (important)

- Deterministic rules first; LLM only where judgment is needed.
- All LLM calls go through one module `/apps/worker/src/llm/` with: prompt templates versioned in files, zod output schemas, token + cost logging, timeout, one retry.
- Prompts must instruct the model to: only judge what is visible in the provided screenshot/DOM, return `not_detectable` when uncertain, cite the element or screen region as evidence, and never invent store facts, statistics or revenue numbers.
- Never send customer PII (from Shopify orders) to the LLM — send aggregates only.
- Cache LLM results by (checkId, content hash).

## 8. Security, privacy & compliance

- SSRF protection on crawler (see §2.3), sandboxed browser contexts, no credential storage for merchant sites.
- Respect robots.txt user-agent rules where reasonable; identify crawler with a clear user-agent string and contact URL.
- Encrypt Shopify access tokens at rest. Row-level access checks on every query (user can only read their org's data; public reports only via shareToken).
- Privacy policy + terms pages; data retention: delete anonymous audits after 30 days.
- Secrets only in env vars; `.env.example` documented.

## 9. UX / design direction

- Clean, confident, data-dashboard look. Score ring + category bars at top.
- Each finding card: severity color, title, one-line "why it matters", evidence thumbnail, "Show me how to fix" expander, status buttons.
- Plain language — written for a store owner, not a developer. No jargon without a tooltip.
- Fully responsive; light and dark mode.

## 10. Quality

- Unit tests for every check (fixture HTML for pass and fail cases) in `/packages/checks`.
- Integration test for the pipeline using saved HTML snapshots (no live network in CI).
- Playwright E2E for: submit URL → progress → report → email gate → PDF.
- GitHub Actions: lint, typecheck, test on every PR.
- ESLint + Prettier; conventional commits.

## 11. Environment variables (initial)

```
DATABASE_URL=
REDIS_URL=
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-5-5
PAGESPEED_API_KEY=
STORAGE_BUCKET_URL=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=
RESEND_API_KEY=
ADMIN_NOTIFY_EMAIL=
TURNSTILE_SECRET_KEY=
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
AUTH_SECRET=
SENTRY_DSN=
# Phase 2
SHOPIFY_API_KEY=
SHOPIFY_API_SECRET=
SHOPIFY_SCOPES=
TOKEN_ENCRYPTION_KEY=
```
