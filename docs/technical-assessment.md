# StoreLens technical assessment — December 2026

Baseline: `main` at `8e01bcc`. Method: full read of the monorepo (web, worker, checks, shared,
analytics, platform, db, ui), the unit-test suite (424 passing, 2 skipped), CI config, an
independent security review (fixes merged in #22) and a live production audit run.

## 0. Production status — blocking

| Area                                  | Status                                                                                                                                                                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app (Vercel)                      | Up. All pages 200, security headers live, migrations applied on deploy.                                                                                                                                                                           |
| Database / auth (Supabase)            | Up.                                                                                                                                                                                                                                               |
| AI (Gemini free tier, fallback chain) | Working.                                                                                                                                                                                                                                          |
| **Audit worker (Render free)**        | **Not processing jobs.** A real audit queued on 2 Dec stayed `queued` for 6+ minutes. The documented worker URL returns _Not Found_; the wake-up ping fails silently. The worker service is deleted, suspended (free hours exhausted) or renamed. |
| Bot protection                        | Cloudflare **test** keys in production — always pass.                                                                                                                                                                                             |
| Payments, Shopify app                 | Code ready; no credentials yet.                                                                                                                                                                                                                   |

Until the worker runs, no customer can complete an audit. This is the top priority and needs
access to the Render (or replacement host) dashboard.

## 1. Architecture (keep — it is sound)

- **pnpm + Turborepo monorepo**: `apps/web` (Next.js 16 App Router, React 19, Tailwind 4),
  `apps/worker` (BullMQ + Playwright), `packages/{shared,db,checks,analytics,platform,ui}`.
- **Data**: Postgres via Prisma 7 (Supabase), RLS enabled on every table, migrations applied by
  the production build.
- **Jobs**: Redis (Upstash) queue → worker crawls the store with Playwright on mobile and
  desktop, runs 41 checks, PageSpeed Insights, two LLM vision checks, scores, crops evidence,
  persists.
- **Auth**: Supabase (hashed passwords, magic link), roles user / admin / superadmin enforced
  server-side.
- **Money**: Stripe checkout, portal, signed + idempotent webhooks (no credentials yet);
  admin request/approve fallback.

No rewrite is justified. The work is depth, accuracy and completeness.

## 2. Audit engine

**Pipeline**: home, one collection, one product (best seller), cart (+ cart drawer after a real
add-to-cart) × mobile + desktop; DOM snapshot (2,000 elements with boxes/selectors), full-page
and above-fold screenshots, HTML, scripts, resource accounting; PSI for home + product × 2
devices; Claude vision for two checks; 10¢ LLM cap per audit.

**Coverage against the target categories**

| Category       | Status              | Notes                                                                                                                                                                                                                                            |
| -------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. CRO         | Partial — strongest | 30+ checks (value prop, CTA, ATC, sticky ATC, price, variants, bundles, upsell, drawer, free shipping, express pay, trust, reviews, urgency). Missing: subscriptions, info hierarchy, UGC, media quality. Checkout is never visited (by design). |
| B. UX          | Thin                | Filters/sort, quick add, badges, search presence, tap targets. Missing: navigation depth, search quality, accessibility (no axe), dead ends/404s.                                                                                                |
| C. Behavioural | Missing             | Findings have no "observed vs hypothesis" field.                                                                                                                                                                                                 |
| D. Performance | Partial             | LCP (home mobile only), CLS, page weight, console errors. INP, TBT, render-blocking, unused JS, image formats, third-party cost and desktop/product PSI runs are fetched or available but unused.                                                |
| E. SEO         | Partial             | Title, meta, H1, product schema, canonical, OG, alt, lang — computed in the web app, not stored as findings. Missing: robots/sitemap/noindex, duplicates, internal links.                                                                        |
| F. Tracking    | Partial             | Regex detection of 9 tools. Missing: duplicate IDs, Shopify web-pixel sandbox detection (likely false "not detected" for Meta/TikTok installed via sales channels), fired-vs-present.                                                            |

**Accuracy bugs (fix first)**

1. The cart-drawer screenshot is likely closed by the popup dismisser before capture
   (`browser/capture.ts` runs `dismissPopups` even with `skipNavigation`).
2. Drawer checks read the whole product-page DOM (and a cloned PDP when no drawer opens), so
   `cart.upsell`, `cart.express_checkout`, `cart.free_shipping_bar` can pass on product-page
   elements — false passes.
3. A 170 s hard timeout discards the whole audit instead of saving partial results.

**Scoring** (`packages/shared/src/scoring.ts`): impact-weighted pass rate per category, weighted
overall. Weaknesses: `mobile_ux` (2 checks) carries 10 %; no coverage gate on the overall score;
confidence ignored; `not_detectable` dropped from the denominator tends to inflate weak stores.

**Evidence**: good — every non-N/A finding requires evidence (selector, quoted text, crop with
highlight, metric + threshold, or note).

## 3. Product surface — functional vs placeholder

- **Fake data path**: `/app/[storeId]` analytics + demographics use seeded demo data for real
  stores. Disabled in production by feature flags; must stay off until real data feeds it
  (Shopify snapshot / GA4).
- **Copy that over-promises or is stale**: services list marks Shopify connection and payments
  "coming soon" (both built); FAQ hardcodes "no admin access / payments coming soon"; landing
  analytics preview promises before/after tracking that does not exist; report hardcodes plan
  names for locked sections; legal pages fall back to placeholders.
- **Inconsistent flows**: two customer workspaces (`/dashboard` + `/account/*` vs `/app/*`);
  `historyDays` enforced only on the dashboard list; dashboard "issues to fix" ignores issues
  marked done; target market required but its output is Premium-only.
- **Unused models**: `AuditSchedule`, `Experiment`, `Insight`, `ProductAuditRow`,
  `Organization.plan`, `Organization.whiteLabel`, `Audit.kind=deep`.
- **Missing entirely**: audit comparison, scheduled audits/alerts, competitors, teams /
  workspaces, API keys, affiliates, bonus credits ledger, DB feature flags, audit log.

## 4. Performance and code quality

- `loadReport` runs twice per report view (metadata + page) — wrap in `cache()`.
- Home page is fully dynamic only because pricing reads the session; recharts ships to the
  landing page.
- `usageSince` and admin MRR load whole tables to count in memory.
- In-memory rate limits don't hold across serverless instances — move to Redis.
- 8 money formatters, 4 date formatters, 2 free-feature definitions — consolidate.
- `components/admin/forms.tsx` (735 lines) — split per page.

## 5. Testing

424 unit/integration tests (engine well covered: 144 check tests, worker pipeline against a
fixture store; shared billing/Shopify/pixels pure functions). E2E covers the anonymous audit
flow on mobile + desktop. **Not covered**: every API route with auth or money (Stripe webhook,
checkout, plan requests, admin changes, refunds), cross-user access attempts, auth flows,
web SSRF guard, AI input sanitising. Plan: real-Postgres integration tests (CI already provides
it; embedded-postgres locally) with `currentUser` mocked at the edge.

## 6. Roadmap (re-prioritised)

Ordering principle: a working, accurate core before breadth. Zero budget: everything below runs
on free tiers; paid dependencies are called out.

1. **P0 — make it work and tell the truth** (days)
   - Restore the audit worker (needs dashboard access); alert when jobs wait > 5 min.
   - Fix drawer capture and the false-pass drawer checks; partial results on timeout.
   - Fix stale/over-promising copy; enforce `historyDays` everywhere; `cache()` the report.
   - Real Turnstile keys (free).
2. **Phase 2 — CRO engine** (1–2 weeks): use all PSI data (INP, TBT, render-blocking, images,
   third-party, desktop); accessibility (axe-core); SEO indexability + store SEO as findings;
   tracking depth (web pixels, duplicates); subscription/UGC checks; observed-vs-hypothesis on
   findings; AI vision review of every captured page with mandatory evidence; coverage-gated
   scoring; impact × confidence × effort priority matrix.
3. **Phase 3 — reports and monitoring**: audit-to-audit comparison (by store + check),
   resolved/returned issues, page-level and device comparison, 30-day roadmap, scheduled
   audits (model exists) with score-drop and regression alerts, competitor comparison.
4. **Phase 4 — monetisation**: generic plan creation (4th "Agency" tier), entitlements for every
   feature (AI, competitors, schedules, white-label, API, seats), bonus-audit ledger, grace
   periods, failed-payment handling, tests for every billing path.
5. **Phase 5 — affiliate program**: applications, referral links + cookie attribution
   (configurable window, first/last click), commissions created only from confirmed
   `invoice.paid`, reversed on refund, payouts with manual approval, fraud checks, admin console.
6. **Phase 6 — admin control centre**: ARR/churn/upgrades, bonus audits, audit-job monitoring,
   DB feature flags, maintenance mode, audit log + security events.
7. **Phase 7 — production readiness**: Redis rate limits, integration-test suite for the 10
   required scenarios, performance fixes, consolidation refactors, docs.

**External dependencies (no fakes):** worker hosting (free tier, needs dashboard), Google
PageSpeed API key (free), Turnstile keys (free), Stripe and Shopify app credentials (free to
create), GA4 / Search Console OAuth (free, needs Google Cloud project), Resend (free tier).
