# Growth Suite — discovery, gap analysis and implementation proposal

Status: **Phase 0 in progress (2026-11-30).** Brief: enhance the live StoreLens audit with data connections, analytics/demographics dashboards, 70+ checks, a recommendations engine, an A/B test analyzer, a mobile audit and report UX — without rewriting or breaking the public audit flow. This document supersedes the remaining items of `phase-2.md` (its finished parts — data model, revenue estimator — are reused; its open items are mapped into the brief's phases in §5).

## 1. What exists (discovery)

| Area      | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework | pnpm + Turborepo monorepo. `apps/web` Next.js 16 App Router (React 19, Tailwind 4, next-themes, Sentry), `apps/worker` BullMQ + Playwright, `packages/shared` (zod schemas, constants, scoring, revenue math), `packages/db` (Prisma 7 + `pg` adapter), `packages/checks` (41 checks, extractor, fixture harness), `packages/ui` (Button, Card, Badge, ScoreRing, CategoryBars, FindingCard). TypeScript strict, ESLint 10, Vitest 5, Playwright E2E, GitHub Actions CI.                                                                           |
| Database  | Supabase Postgres (free, us-east-1). 19 models incl. Phase 2 tables already migrated: `StoreMetrics`, `Insight`, `Experiment`, `AuditSchedule`, `ProductAuditRow`; `CheckDefinition` has `uplift`, `upliftOverride`, `ownerType`, `hoursEstimate`.                                                                                                                                                                                                                                                                                                 |
| Auth      | Supabase Auth via `@supabase/ssr` (magic link + Google button; Google OAuth client not configured yet). `User` mirrored on first request; `ADMIN_EMAILS` → admin role. Row-level access helpers: `canManageAudit`, `canManageStore`, share tokens.                                                                                                                                                                                                                                                                                                 |
| Crawler   | Worker pipeline: validate URL (SSRF guard, DNS pinning) → platform detection (DOM, `/products.json`, `/cart.js`) → page discovery (home, collection, product, cart, cart drawer) → capture mobile 390×844 + desktop 1440×900 (screenshots, DOM snapshot with geometry, network metrics, console errors) → PSI (home + product, mobile + desktop; LCP/CLS/INP, lab + field) → checks → scoring → evidence crops → personalization (LLM, mock in prod) → persist. All store HTTP goes through Chromium (ADR-012). Budget 6 pages / 90 s / 3 min job. |
| Scoring   | `priority = impact × confidence / effort`; 7 weighted categories (product page 25, speed 15, trust 15, cart 15, AOV 10, navigation 10, mobile 10) excluding `not_detectable`; quick wins (effort ≤ 2) and AOV picks.                                                                                                                                                                                                                                                                                                                               |
| Report    | `/audits/[id]/report` (owner/creator), `/r/[token]` (share, read-only), `/r/[token]/print` (PDF via worker). Score ring, category bars, "Where the money is" (revenue estimator, owner-only), quick wins, AOV opportunities, findings by category with evidence crops and fix steps, checklist, lead form, email gate (top 3 free). Dashboard = list of audits. Admin: overview, audits, failed, leads, checks & uplift.                                                                                                                           |
| Env vars  | Documented in `.env.example`/README: DB, Redis, Supabase, Turnstile, Resend, PSI, Anthropic, storage (S3), Sentry, legal, `WORKER_WAKE_URL`. Production: Vercel (web), Supabase, Upstash Redis, worker on the owner's Mac (ADR-013; Render blocked without a card).                                                                                                                                                                                                                                                                                |
| Security  | Anonymous audits: Turnstile verified server-side in `POST /api/audits` **before** `createAudit` enqueues anything; 3 audits/IP/day (Postgres count, ADR-005). **Gaps:** production runs Cloudflare's _test_ keys (`1x…AA`), signed-in accounts have no limit, no short-window burst limit, no explicit refusal of test keys in production.                                                                                                                                                                                                         |

### Exists vs. missing, per module

| Module                | Already there                                                                                                                                                                                                                                                                                                                             | Missing                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.5 Security          | Server-side Turnstile check, anon per-IP daily limit                                                                                                                                                                                                                                                                                      | Real keys, test-key refusal in prod, per-account limit, per-IP burst limit                                                                                                                                                                                                                                                                          |
| 1 Data connections    | Supabase Google _sign-in_ route; `StoreMetrics` (manual) with `source` enum (`manual`/`shopify`); platform detection for 8 platforms (checks `appliesTo: shopify                                                                                                                                                                          | *`)                                                                                                                                                                                                                                                                                                                                                 | GA4 OAuth + Data API, Shopify Admin OAuth, WooCommerce REST, `PlatformAdapter` interface, demo mode, token storage/encryption, API cache |
| 2 Analytics dashboard | PSI metrics per audit; recharts not installed                                                                                                                                                                                                                                                                                             | Everything (KPI cards, charts, funnel, tables, device split, insight lines)                                                                                                                                                                                                                                                                         |
| 3 Demographics        | —                                                                                                                                                                                                                                                                                                                                         | Everything (GA4-dependent; demo data otherwise)                                                                                                                                                                                                                                                                                                     |
| 4 Theme audit         | 41 checks covering 23 of the 33 requested topics (sticky ATC, urgency, trust badges, reviews, video via `pdp.image_count`, shipping/returns near ATC, delivery estimate, express pay, cart upsell, post-purchase upsell, bundles/quantity breaks, free-shipping bar, filters/sorting, tap targets, page weight, LCP/CLS, console errors…) | 10 new topics + depth: size guide, FAQ accordion, search autocomplete/typo tolerance, exit-intent, subscription option, CTA contrast, image optimization (format/lazy/dimensions), app-script bloat detail, breadcrumbs, wishlist, guest checkout, address autocomplete, checkout trust seals, photo reviews/UGC, review count. Target ≥ 70 checks. |
| 5 Recommendations     | Fix guides per check (what/why/steps/free/app/measure), priority, quick wins, AOV picks, revenue ranges (11 sourced), owner/hours                                                                                                                                                                                                         | Section grouping, platform-specific steps (Woo), confidence level, "Do first" top 5, AOV booster pack with data-driven free-shipping threshold, CTR section with test ideas                                                                                                                                                                         |
| 6 A/B analyzer        | `Experiment` table + `ExperimentPlan` schema (plan only); `EXPERIMENT_DEFAULTS`                                                                                                                                                                                                                                                           | All statistics (z-test, CI, power, SRM, sample size/MDE/duration), input UI/CSV, verdict, cumulative chart, backlog generator, unit tests                                                                                                                                                                                                           |
| 7 Mobile audit        | 2 viewports, 2 mobile checks (tap targets, sticky ATC), PSI CWV                                                                                                                                                                                                                                                                           | 5 viewports with annotated screenshots, 13+ mobile checks, mobile score, mobile/desktop CVR gap                                                                                                                                                                                                                                                     |
| 8 Reports & UX        | Share link, PDF, checklist, dark/light mode, responsive report, admin                                                                                                                                                                                                                                                                     | App sidebar/shell, audit history with score trend, CSV export, sample report link, skeletons/empty/error states audit                                                                                                                                                                                                                               |

## 2. Principles (unchanged)

- Evidence or `not_detectable` — never guessed; estimates always show inputs and sources (ADR-015).
- Public audit flow unchanged; every new module behind a feature flag (`FEATURE_*`, server-evaluated, default off in production until each phase ships).
- Secrets only in env vars, documented in README/.env.example; tokens encrypted at rest (`TOKEN_ENCRYPTION_KEY`, AES-256-GCM) and never logged.
- Deterministic first, LLM only where judgment is needed (unchanged; no LLM in dashboards/stats).

## 3. Proposed changes (files, routes, schema)

### 3.1 Phase 0 — security (this PR)

- `packages/shared/src/rate-limit.ts` + test: `AUDIT_RATE_LIMITS` (anonymous 3/day, account 25/day, per-IP burst 6/10 min) and pure `auditRateLimitDecision()`.
- `apps/web/src/lib/audits.ts`: apply burst (all requests), anonymous daily (existing), account daily (new; admins exempt); 429 with `Retry-After`.
- `apps/web/src/lib/turnstile.ts`: `isTurnstileTestKey()` / `turnstileUsesTestKeys()`; production keeps accepting Cloudflare test keys (owner decision 2026-11-30: never take the public audit offline) but logs a warning; only a missing secret refuses anonymous audits. Env names stay `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`; real keys replace the test ones when the owner creates the widget.
- Deployment: shipped with the test keys still in place; the real widget for `storelens-beige.vercel.app` is swapped in via Vercel env vars whenever available (no code change needed).

### 3.2 Phase 1 — platform adapter, demo data, dashboards

- `packages/platform/` (new): `PlatformAdapter` interface { `id`, `detect(capture)`, `fixSteps(checkId, vars)`, `editorLink(kind, ctx)` }, adapters `shopify`, `woocommerce` (+ `generic`). Checks keep one definition; `fixGuide` becomes per-platform (`fixGuides: { shopify, woocommerce, generic }`, falling back to the current text). Report renders the connected/detected platform's steps.
- `packages/analytics/` (new): typed `AnalyticsSnapshot` (KPIs with deltas, time series, funnel, breakdown tables, segments) — the single shape the dashboards render; providers: `demo` (deterministic seeded generator, labelled "Demo data"), `ga4`, `shopify` (Phase 2).
- DB: `DataConnection` { `storeId`, `provider` (`ga4` | `shopify_admin` | `woocommerce`), `status`, `encryptedCredentials`, `externalId` (GA4 property / shop domain / site URL), `scopes`, `lastSyncAt`, `error` }, `AnalyticsCache` { `connectionId`, `key`, `range`, `payload`, `fetchedAt`, `expiresAt` }. Migration `phase3_connections`.
- Routes: `/app` shell with sidebar (Overview, Analytics, Demographics, Theme Audit, Recommendations, A/B Tests, Mobile, Settings) scoped per store: `/app/[storeId]/…`; `GET /api/stores/:id/analytics?range&compare`, `GET /api/stores/:id/demographics?range`. Recharts components in `packages/ui/src/charts/` (line/area, bar, donut, funnel) + `InsightLine` (rule-based takeaway generator with tests).
- Flags: `FEATURE_APP_SHELL`, `FEATURE_ANALYTICS`.

**Phase 1 as built (branch `feat/growth-phase1-dashboards`):**

- `packages/analytics`: raw provider shape (`RawAnalytics` / `RawDemographics`) → pure builders (`buildAnalyticsSnapshot`, `buildDemographicsSnapshot`) → snapshot. Providers only produce raw data, so GA4/Shopify/Woo in Phase 2 reuse every formula, insight rule and page. Deterministic demo provider seeded by store id (same day = same numbers in every range). Insight lines are rule-based and fall back to neutral text on thin data; catch-all buckets ("Other", "Unknown") are never ranked or named.
- `packages/platform`: `PlatformAdapter` (`adaptFixGuide`, `editorLink`, `connections`); Shopify passes guides through unchanged (and `unknown` maps to Shopify, so the public audit is unchanged); WooCommerce has written steps for 20 checks and neutral steps for the rest; generic adapter for other platforms. Applied in `report-data.ts`.
- Web: `/app` → user's latest store or `/app/demo`; `/app/[storeId]` (Overview), `/analytics`, `/demographics`, `/audit` (Theme Audit = audit history linking to existing reports, scoped to the viewer's own audits); `GET /api/stores/:id/analytics|demographics`. Access: demo public, real stores via `canManageStore`. Charts in `packages/ui` (recharts 3.10.1 pinned) using validated `--chart-*` tokens.
- No schema change in Phase 1: `DataConnection` / `AnalyticsCache` move to Phase 2 with the connections that need them.
- Flags: `FEATURE_APP_SHELL`, `FEATURE_ANALYTICS`, `FEATURE_DEMOGRAPHICS` (unset = on in dev, off in production).

### 3.3 Phase 2 — connections

- GA4: Google OAuth (own client, scope `analytics.readonly`), `/api/connections/ga4/start|callback`, property picker, Data API `runReport` queries for KPIs/time series/funnel (event-based)/channels/devices/demographics (Google signals needed for age/gender/interests; otherwise `not available`). Cache 15 min, respect quota errors.
- Shopify Admin: OAuth app (Partner account required; scopes `read_orders`, `read_products`, `read_customers` — protected customer data approval needed), `/api/connections/shopify/start|callback`, webhooks (`app/uninstalled`, GDPR). Order aggregates → AOV, revenue, repeat rate, co-purchase pairs; feeds `StoreMetrics(source=shopify)`.
- WooCommerce: consumer key/secret form (read-only key), REST `/wp-json/wc/v3/orders|products|reports`; stored encrypted.
- Flags: `FEATURE_CONNECTIONS_GA4`, `FEATURE_CONNECTIONS_SHOPIFY`, `FEATURE_CONNECTIONS_WOO`.

### 3.4 Phase 3 — checks 41 → 70+ and recommendations

- New checks in `packages/checks/src/checks/` with fixtures (pass/fail) each; new categories stay within the 7 existing ones; CWV thresholds unchanged. `appliesTo` gains `woocommerce`.
- `packages/shared/src/recommendations.ts`: builds `Recommendation[]` from findings + insights + analytics (section, change, steps per platform, why, evidence, impact L/M/H, effort S/M/L, priority, confidence, "do first" top 5, AOV booster pack with threshold = 1.2–1.3 × AOV when real AOV exists, CTR section). Report tab + CSV.
- Flag: `FEATURE_RECOMMENDATIONS`.

### 3.5 Phase 4 — A/B analyzer

- `packages/shared/src/stats.ts`: two-proportion z-test, Wilson/normal CI, power, sample size/MDE/duration, SRM chi-square, cumulative series; unit tests against published values and edge cases.
- DB: `ExperimentResult` { `experimentId`, `variantKey`, `visitors`, `conversions`, `recordedAt`, `source` (`manual` | `csv` | `ga4`) }. Routes `/app/[storeId]/experiments`, `POST /api/experiments/:id/results`, CSV import; backlog generator from findings.
- Flag: `FEATURE_AB_ANALYZER`.

### 3.6 Phase 5 — mobile audit

- Worker: `MOBILE_VIEWPORTS` 360/390/414/768/1024 captured for home + product (budget-aware: extra viewports are screenshots + geometry only), annotated screenshots; 13 new `mobile_ux` checks; mobile score = `mobile_ux` + speed(mobile) blend; CVR gap from analytics when connected.
- Flag: `FEATURE_MOBILE_AUDIT`.

### 3.7 Phase 6 — reports and UX

- Audit history + score trend per store, CSV export of findings/recommendations, sample report (`/sample` → a curated demo-store audit), skeleton/empty/error states, README/DEPLOY/ADR updates.

## 4. Env additions (documented as they land)

`FEATURE_*` flags; `TOKEN_ENCRYPTION_KEY`; `GOOGLE_OAUTH_CLIENT_ID/SECRET` (GA4); `SHOPIFY_API_KEY/SECRET/SCOPES` (already reserved in `.env.example`); nothing for WooCommerce (per-store credentials in DB).

## 5. Mapping of the earlier Phase 2 plan

| phase-2.md item                            | Growth Suite phase                             |
| ------------------------------------------ | ---------------------------------------------- |
| B1 revenue estimator                       | done                                           |
| B3 action plan, B4 deep links              | Phase 3 (recommendations)                      |
| A1 design review, A2 copy review           | Phase 3 (CTR section) — LLM parts stay flagged |
| A4 app bloat                               | Phase 3 checks (app-script bloat)              |
| B2 experiment backlog                      | Phase 4                                        |
| B5 schedules/history                       | Phase 6 (history) + schedules                  |
| A3 deep audit, A5 verticals, A6 competitor | after Phase 6                                  |
| C1–C6 Shopify app                          | Phase 2 (connections)                          |

## 6. Open items needing the owner

1. Cloudflare Turnstile production keys for `storelens-beige.vercel.app` (Phase 0).
2. Google Cloud OAuth client (GA4 scope + sign-in) — Phase 2.
3. Shopify Partner account + protected customer data request — Phase 2.
4. Always-on worker host (schedules, re-audits) — the worker still runs on the owner's Mac.
