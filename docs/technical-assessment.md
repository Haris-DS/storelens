# StoreLens technical assessment

- **First written:** 2 December 2026, against `main` at `8e01bcc`.
- **Updated:** 8 December 2026, against `main` at `f7c62d0` (pull requests #24 to #56).
  - Every finding below carries its status today: **Resolved**, **Partly resolved** or **Open**.
  - Each status was checked in the code, with the file or pull request that changed it.
- **Method:** a full read of the monorepo, the test suites, CI, and a live production audit run (first version). The update re-checked each claim in the code. Statuses marked "inferred" come from searching the code, not from running it.
- **Security findings** are tracked privately and are not listed in this public document (see `SECURITY.md`).

## 0. Production status

| Area                         | 2 December                                                                                               | Today                                                                                                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app (Vercel)             | Up; migrations applied on deploy                                                                         | Unchanged: each production build applies pending migrations first (`scripts/vercel-migrate.mjs`). `/api/health` is available for uptime checks.                                                                                    |
| Database and auth (Supabase) | Up                                                                                                       | Unchanged. Supabase Free keeps no automatic backups.                                                                                                                                                                               |
| AI                           | Gemini free tier with fallbacks                                                                          | Web: Google → Groq → Anthropic. Worker: a free chain (Gemini → OpenRouter → Groq) when a free key is set, else AI-judged checks are "not verifiable".                                                                              |
| **Audit worker**             | **Down.** It was hosted on Render's free tier, and the service had disappeared, so audits stayed queued. | **Resolved.** It runs on GitHub Actions (ADR-014, #25), started by the web app on every queued job and once a day at 04:05 UTC. Failed dispatches go to Sentry, and the admin overview warns about backlog and stuck audits (#47). |
| Payments                     | Code ready, no credentials                                                                               | Unchanged in code. Whether Stripe keys are set can only be checked in Vercel.                                                                                                                                                      |
| Shopify                      | Code ready, no credentials                                                                               | **Partly resolved.** Merchants can connect with their own app or Admin API token, stored encrypted (#33). The one-click StoreLens app still needs app credentials.                                                                 |

## 1. Architecture (keep: it is sound)

- **Monorepo:** pnpm and Turborepo.
  - `apps/web`: Next.js 16 App Router, React 19, Tailwind 4, on Vercel.
  - `apps/worker`: BullMQ and Playwright, on GitHub Actions.
  - `packages/{shared,db,checks,analytics,platform,ui}`.
- **Data:** Postgres through Prisma 7 on Supabase. Every table has row-level security, enforced by `packages/db/test/rls.test.ts`. Migrations are applied by the production build.
- **Jobs:**
  - The web app adds a BullMQ job in Upstash Redis and dispatches the worker workflow.
  - The worker runs until its queues are idle, then exits.
  - Each audit crawls the store with Playwright on mobile and desktop, runs the registered checks, PageSpeed Insights and the AI-judged checks, scores the findings, crops evidence and saves the result.
  - On `main` today, Redis is the only record of a queued job. An audit that waits 10 minutes is marked `STALLED`.
  - Pending in #55 (ADR-016): Postgres becomes the source of truth. A reconciler re-creates lost jobs. Heartbeats and run fencing keep a stale worker from writing. An audit waits up to 24 hours instead of 10 minutes.
- **Checks:** 61 registered (`packages/checks/src/registry.ts`), up from 41.
  - 5 run only when the merchant pastes a page.
  - 3 measure tracking readiness and are reported but not scored.
- **Auth:** Supabase (hashed passwords, magic link). The roles user, admin and superadmin are enforced on the server. Sign-up approval is on by default (#38).
- **Money:**
  - Stripe checkout, portal, and signed, idempotent webhooks, with an admin request and approve fallback.
  - Amounts are shown in US dollars using the European Central Bank's daily reference rates (ADR-017). Billing amounts are never converted.
- **Operations:**
  - Sentry for the web app and the worker.
  - A daily retention clean-up (#44).
  - CI: format, lint, typecheck, tests on Postgres and Redis, an end-to-end job, and a gitleaks secret scan with this repository's rules (#53).

No rewrite is justified. The work is depth, accuracy and completeness.

## 2. Audit engine

**Pipeline.**

- Pages: home, one collection, one product (the best seller) and the cart, plus the cart drawer after a real add-to-cart, each on mobile and desktop. A page the merchant pastes is captured first (#26).
- Captured per page: a DOM snapshot of up to 2,000 elements, full-page and above-the-fold screenshots, an axe accessibility scan (#30), tracking beacons (#32), and an 8-second watch for popups on the first mobile visit (#40).
- PageSpeed Insights for home and product, each on mobile and desktop.
- The AI step costs at most 10¢ per audit and has its own deadline.

**Coverage by category**

| Category       | 2 December                                                                      | Today                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. CRO         | Missing subscriptions, UGC, information hierarchy, media quality                | **Partly resolved.** Subscribe-and-save and photo-review checks were added (#24). Information hierarchy and media quality are still missing (inferred). Checkout is never visited, by design. |
| B. UX          | No accessibility checks; no navigation depth, search quality or dead-end checks | **Partly resolved.** axe-core accessibility was added (#30). Navigation depth, search quality and broken links are still missing (inferred).                                                  |
| C. Behavioural | No "observed vs hypothesis"                                                     | **Resolved.** Each finding is labelled observed or inferred from its confidence, in the report and the FAQ (#24).                                                                             |
| D. Performance | INP, TBT, render-blocking, unused JS, images and third-party cost unused        | **Partly resolved.** Six PageSpeed checks were added (#24). Desktop PageSpeed results are fetched and stored, but no check reads them.                                                        |
| E. SEO         | Computed in the web app, not stored as findings                                 | **Partly resolved.** A `noindex` signal was added, still computed at report time. robots.txt, sitemap, duplicate-content and internal-link checks are still missing (inferred).               |
| F. Tracking    | Regex detection of 9 tools                                                      | **Resolved.** 30 tools are detected from page code and network beacons, fired vs installed, including Shopify's sandboxed web pixels and duplicate GA4 and Meta IDs (#24, #32).               |

**Accuracy bugs found on 2 December**

1. The cart-drawer screenshot was closed by the popup dismisser before capture. **Resolved** (#24).
2. Drawer checks read the whole product page, so drawer checks could pass on product-page elements. **Resolved:** drawer checks now see only the drawer (#24, #25).
3. A 170-second hard timeout discarded the whole audit. **Partly resolved.**
   - The budget is now 240 seconds.
   - The crawl skips pages instead of failing.
   - The AI step can no longer fail the audit (#36).
   - When the job timer fires, nothing is saved yet: partial results are still open.

**Scoring** (`packages/shared/src/scoring.ts`)

- `mobile_ux` carried 10% with only 2 checks. **Resolved:** it has 7 checks now.
- No coverage gate on the overall score. **Resolved:**
  - a category needs at least 40% coverage and 2 checks;
  - the overall score needs at least 50% of the weight (#24).
- Confidence was ignored. **Resolved:** findings below 0.7 confidence count at half weight.
- `not_detectable` was dropped from the denominator. **Partly resolved:** still dropped, but limited by the coverage gates.

**Evidence:** unchanged, and still good. Every finding that is not "not applicable" needs evidence (`packages/shared/src/schemas/check.ts`).

## 3. Product surface

| Finding (2 December)                                                                                                                            | Today                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/app/[storeId]` analytics and demographics use generated demo data for real stores; off in production by feature flags                         | **Open.** Still generated, and still off by default in production. Real data now exists to replace it: the Shopify connection's order sync and store insights (#33).                   |
| Services list marks Shopify connection and payments "coming soon"                                                                               | **Open.** The Shopify entry is stale since #33. The payments entry is accurate while Stripe has no keys.                                                                               |
| FAQ hardcodes "no admin access" and "payments coming soon"                                                                                      | **Partly resolved.** The check count is computed from the registry. The payments line is still hardcoded, and the admin-access answer doesn't mention the optional Shopify connection. |
| Landing analytics preview promises before/after tracking                                                                                        | **Resolved.** It is labelled "Coming soon" and "Sample data" (#24).                                                                                                                    |
| Report hardcodes plan names for locked sections                                                                                                 | **Resolved:** "Available on paid plans" (#24).                                                                                                                                         |
| Legal pages fall back to placeholders                                                                                                           | **Open in code.** The placeholders show while `NEXT_PUBLIC_LEGAL_*` are unset. Production values can only be checked in Vercel.                                                        |
| Two customer workspaces (`/dashboard` and `/account/*` vs `/app/*`)                                                                             | **Open.** `/app` is behind a feature flag.                                                                                                                                             |
| `historyDays` enforced only on the dashboard list                                                                                               | **Open.** Report pages, `/account/*` and `/app/*` don't apply it.                                                                                                                      |
| Dashboard "issues to fix" ignores issues marked done                                                                                            | **Open.**                                                                                                                                                                              |
| Target market required, but its output is for paid plans only                                                                                   | **Open.** The form requires it and the API doesn't. Free reports show only the market badge.                                                                                           |
| Unused models: `AuditSchedule`, `Experiment`, `Insight`, `ProductAuditRow`, `Organization.plan`, `Organization.whiteLabel`, `Audit.kind = deep` | **Open** (inferred: no reads or writes found).                                                                                                                                         |
| Missing: audit comparison, scheduled audits and alerts, teams, API keys, affiliates, a bonus-credit ledger, database feature flags              | **Open.**                                                                                                                                                                              |
| Missing: competitors                                                                                                                            | **Partly resolved.** Store and product intelligence scans any Shopify store's public catalogue, with change tracking (#37). There is no competitor audit comparison.                   |
| Missing: audit log                                                                                                                              | **Partly resolved.** Sign-ups, sign-ins and failed logins are logged, with an admin page (#38). Admin actions are not logged.                                                          |

**New since 2 December, to keep accurate:**

- The landing page says "61+ checks per audit". A store audit without a pasted page runs at most 56 registered checks, so the copy needs rewording (AGENTS.md: count the registry first).
- ADR-008 still describes Claude-only model selection, although production defaults to the free AI chain.

## 4. Performance and code quality

| Finding (2 December)                                                                          | Today                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loadReport` runs twice per report view                                                       | **Resolved.** Metadata uses a cheap cached access check, and the page loads the report once (#47).                                                                                                              |
| Home page fully dynamic because pricing reads the session; recharts ships to the landing page | **Open.** Pricing now streams in `Suspense`, but the page is still `force-dynamic` and the sample charts still ship. Bundle size not measured.                                                                  |
| `usageSince` and admin MRR load whole tables to count in memory                               | **Open.** `usageSince` is scoped per user and period. Admin MRR still loads every subscription.                                                                                                                 |
| Rate limits                                                                                   | **Partly resolved.** Audit, lead and AI-budget limits count in Postgres, so they hold across serverless instances. The rest is part of the private security review.                                             |
| 8 money formatters, 4 date formatters, 2 free-feature definitions                             | **Partly resolved.** Currency display is centralised (ADR-017), but a few helpers bypass it. Date formatters and free-feature definitions are unchanged; the latter have grown to two named plus inline copies. |
| `components/admin/forms.tsx` (735 lines)                                                      | **Open:** now 759 lines.                                                                                                                                                                                        |

## 5. Testing

- On 2 December, 424 tests passed.
- In CI on `main`'s latest merge (#56), 714 tests passed with 0 skipped: checks 208, worker 134, shared 132, web 119, analytics 85, db 27, platform 9.
- The end-to-end job covers the anonymous audit flow on mobile and desktop, plus the image proxy, store scans and the email gate.

| Gap (2 December)                                                            | Today                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe webhook, checkout, plan requests, admin changes and refunds untested | **Open.** Billing rules are tested as pure functions only.                                                                                                                                                                                    |
| Cross-user access attempts                                                  | **Partly resolved.** Ownership and cached-audit rules are unit-tested, and an end-to-end test checks that another browser can't take an unclaimed audit. There are no route-level tests for stores, Shopify, findings, scans or admin routes. |
| Auth flows                                                                  | **Partly resolved.** Session cookie options are tested. The magic-link end-to-end test runs only with a local mail catcher, not in CI.                                                                                                        |
| Web SSRF guard                                                              | **Open.** The web app's `safe-fetch` has no test. The worker's guard and the image proxy are tested.                                                                                                                                          |
| AI input sanitising                                                         | **Partly resolved.** Contact redaction and the AI budget are tested; chat message sanitising is not.                                                                                                                                          |

**API routes without a test in CI:** 40 of 47. These include every account, admin, billing, Shopify and Stripe route, plus auth sign-up, password, reset and `me`.

**Plan:** add real-Postgres integration tests for the web API routes, with the signed-in user mocked at the edge. CI already provides Postgres and Redis.

## 6. Roadmap (re-prioritised 8 December)

Ordering principle: a working, accurate core before breadth. The budget is zero, so everything below runs on free tiers, and paid dependencies are called out. Done since 2 December:

- the worker restored on GitHub Actions;
- the drawer bugs fixed;
- coverage-gated scoring;
- accessibility, tracking depth, subscription and UGC checks;
- observed vs inferred findings;
- the report loaded once;
- dispatch alerts;
- USD display.

1. **P0: reliable and truthful** (days)
   - Merge and deploy queue recovery (#55): no audit lost or failed for waiting, and stale workers fenced.
   - Save partial results when the job timer fires.
   - Owner actions in configuration: the bot-protection setup listed in `DEPLOY.md`, legal details, and the `main` ruleset described in `AGENTS.md`.
   - Truthful copy:
     - "checks per audit";
     - the services list and FAQ;
     - `historyDays` everywhere;
     - "issues to fix" excluding issues marked done.
   - Security hardening items from the private review.
2. **P1: tests where money and access live**
   - Real-Postgres route tests for billing, the Stripe webhook, admin, account, Shopify and cross-user access.
   - The magic-link end-to-end test in CI.
   - Tests for the web SSRF guard and chat sanitising.
3. **P2: CRO engine depth**
   - Use the desktop PageSpeed data.
   - SEO indexability (robots.txt, sitemap) as stored findings.
   - Navigation depth, search quality and broken links.
   - Information hierarchy and media quality.
   - AI vision review of every captured page, with mandatory evidence.
   - A priority matrix view (impact × confidence × effort is already computed).
4. **P3: reports and monitoring**
   - Audit-to-audit comparison, resolved and returning issues, and device comparison.
   - Scheduled audits (the model exists) with score-drop alerts.
   - Competitor audit comparison, building on store scans.
   - Replace the demo analytics with the Shopify connection's data.
5. **P4: monetisation**
   - Generic plans (a fourth "Agency" tier) and entitlements for AI, scans, schedules, white-label, API and seats.
   - A bonus-audit ledger, grace periods, and failed-payment notices.
6. **P5: affiliate programme**
   - Referral links and attribution.
   - Commissions only from confirmed payments, reversed on refund, with manually approved payouts.
7. **P6: admin control centre**
   - ARR, churn and upgrades.
   - A per-job queue console.
   - Database feature flags, maintenance mode, and a log of admin actions.
8. **P7: production readiness**
   - Performance: a static home page, no charts on the landing page, aggregate queries in admin.
   - Consolidation: dates, free features, admin forms.
   - Remove or use the unused models.
   - Docs: ADR-008.

**Operational notes:**

- Supabase Free has no backups, so export the affected tables before any risky data change (`docs/DEPLOY.md`).
- Migration folders are named by sequence and must sort after the newest one. `prisma migrate dev` names them by today's date, so rename a new folder if needed.

**External dependencies (no fakes):**

- Google PageSpeed API key: free.
- Cloudflare Turnstile keys: free.
- Stripe and Shopify app credentials: free to create.
- GA4 and Search Console OAuth: free, needs a Google Cloud project.
- Resend: free tier.
- The ECB reference-rate feed: free, cite the ECB as the source.
