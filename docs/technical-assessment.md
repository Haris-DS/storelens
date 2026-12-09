# StoreLens technical assessment

- **Verified against:** `main` at `517df0e` (9 December 2026), which includes pull requests up to #58.
- **History:** first written on 2 December 2026 against `8e01bcc`, updated on 8 December against `f7c62d0`. This revision replaces that text. Every statement was re-checked in the code on `main`, not in other documents.
- **Method:** reading the code, running the check registry with `tsx`, `grep`, and the log of the CI run on `517df0e`. Every number comes from the code or from a command in §15.
- **Status labels:**
  - **Implemented:** in the code on `main`.
  - **Partial:** in the code on `main`, with the gap named.
  - **Planned:** not implemented.
  - **In review (PR #n):** only in an open pull request, not on `main`.
  - **Unverified:** depends on production configuration or behaviour that the code cannot show, such as which keys are set in Vercel or GitHub.
- **Security:** this public document names the controls that exist, at a high level only. Vulnerabilities and review findings are handled privately (`SECURITY.md`).

## 1. Summary

- The architecture is sound, and no rewrite is justified. The work ahead is accuracy, reliability, tests and truthful copy.
- The registry has **61 checks**, but no audit runs all 61 and scores them:
  - A store audit without a pasted page tries at most **56**.
  - At most **53** of them count toward the store score.
  - How many are actually verified depends on the store, the captures and the configured keys (§4).
- On `main`, Redis holds the only copy of a queued job. An audit still queued or running 10 minutes after it was created fails as `STALLED`, and an audit that hits the 240-second job limit saves nothing. Queue recovery is in review (#55).
- The landing page's "61+ checks per audit" overstates what an audit runs (§9).
- The StoreLens Master SRS is not in this repository. §13 uses its phase names only, and every phase after Phase 0 is Planned, not implemented.

## 2. Architecture and deployment

| Component         | What `main` does                                                                                                                                                                                                                                                                                                                                                                 | Status                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Monorepo          | pnpm and Turborepo: `apps/web`, `apps/worker`, `packages/{analytics,checks,db,platform,shared,ui}`.                                                                                                                                                                                                                                                                              | Implemented                                                                  |
| Web app           | Next.js 16, React 19, Tailwind 4. The production build applies pending migrations first (`apps/web/vercel.json`, `scripts/vercel-migrate.mjs`, production only, `prisma migrate deploy`).                                                                                                                                                                                        | Implemented. Hosting plan and region: Unverified (`docs/DEPLOY.md`)          |
| Audit worker      | BullMQ and Playwright Chromium in GitHub Actions (`.github/workflows/worker.yml`, ADR-014). The web app dispatches the workflow when it queues an audit or PDF job (`apps/web/src/lib/queue.ts`), and it also runs daily at 04:05 UTC. Two audits at a time. It exits after 30 seconds idle and stops taking jobs after 50 minutes. It runs only from `main` of this repository. | Implemented. Whether the `WORKER_ENABLED` variable is set: Unverified        |
| Queue             | BullMQ on Redis, the only record of a queued job. An audit still queued or running 10 minutes after creation is failed as `STALLED` the next time its status is read (`apps/web/src/lib/audits.ts:319-329`), and the worker then skips it.                                                                                                                                       | Partial. Recovery from Postgres: In review (#55). Redis provider: Unverified |
| Database          | Postgres through Prisma 7, 26 models. Row-level security is enabled on every table, which closes them to Supabase's Data API; `packages/db/test/rls.test.ts` fails if a new table does not enable it.                                                                                                                                                                            | Implemented                                                                  |
| Object storage    | S3-compatible storage for screenshots, evidence crops and capture JSON (`apps/worker/src/services/storage.ts`).                                                                                                                                                                                                                                                                  | Implemented. Provider: Unverified                                            |
| Auth              | Supabase Auth: email and password, and magic links. Roles `user`, `admin` and `superadmin` are checked on the server. New customer accounts wait for admin approval by default (`packages/shared/src/billing.ts:84`).                                                                                                                                                            | Implemented                                                                  |
| AI in the worker  | `LLM_PROVIDER` selects Anthropic (the code default), Gemini, a free chain (Gemini, then OpenRouter, then Groq) or `mock`. The workflow picks the free chain when a free key is set, otherwise `mock`, and the AI-judged checks are then "not verifiable". AI spend is capped per audit (`LLM_MAX_COST_CENTS_PER_AUDIT`, default 10 cents).                                       | Implemented. Which keys are set: Unverified                                  |
| AI in the web app | Report chat, sales chat and the audit brief use `AI_PROVIDER` when set, else the first configured of Google, Groq and Anthropic (`apps/web/src/lib/ai/provider.ts`), with a daily budget counted in Postgres.                                                                                                                                                                    | Implemented. Which keys are set: Unverified                                  |
| Speed data        | Google PageSpeed Insights for the home and product pages, mobile and desktop, when `PAGESPEED_API_KEY` is set (`apps/worker/src/services/psi.ts:155-165`).                                                                                                                                                                                                                       | Implemented. Key: Unverified                                                 |
| Payments          | Stripe Checkout, the billing portal, a signature-checked webhook that records each event once (`StripeEvent`), admin refunds, and a request-and-approve path for plans without Stripe.                                                                                                                                                                                           | Implemented in code. Stripe keys: Unverified                                 |
| Currency          | Amounts shown in US dollars at the European Central Bank's daily reference rates. Billing amounts are never converted (ADR-017).                                                                                                                                                                                                                                                 | Implemented                                                                  |
| Email             | A "report ready" email through Resend when its key is set.                                                                                                                                                                                                                                                                                                                       | Implemented. Key: Unverified                                                 |
| Observability     | Sentry in the web app and the worker, with redaction. `/api/health` checks the database and Redis. The admin overview shows worker dispatch failures, the queue backlog and stuck audits.                                                                                                                                                                                        | Implemented                                                                  |
| Retention         | A daily clean-up job. `RETENTION_MODE=report` (the default) counts what is due and deletes nothing; `delete` deletes it.                                                                                                                                                                                                                                                         | Implemented. Production mode: Unverified                                     |
| CI                | "Lint, typecheck, test" (format, lint, typecheck, unit and integration tests against Postgres, check catalogue up to date); "End-to-end (web + worker + fixture store)" against Postgres and Redis; "Secret scan (gitleaks)" on pull requests and pushes to `main`.                                                                                                              | Implemented                                                                  |
| Legacy files      | `render.yaml` (Render) and `apps/worker/Dockerfile` are still in the repository. The documented deployment runs the worker in GitHub Actions instead (ADR-014), and ADR-003 (Railway) is amended by ADR-013 and ADR-014.                                                                                                                                                         | Stale                                                                        |

## 3. Audit pipeline

Implemented in `apps/worker/src/pipeline/run-audit.ts`:

1. **Validate the URL** with the worker's SSRF guard.
2. **Detect the platform** through the audit browser (ADR-012). Stores not detected as Shopify get a "limited audit".
3. **Discover pages**, following robots.txt (ADR-010). `/checkout`, `/admin` and `/account` are never fetched (`apps/worker/src/services/robots.ts:15`).
   - Pages: the homepage, one collection, one product and the cart. On Shopify the product is the first from the best-selling sort, else the first available product with images from `/products.json`.
   - A pasted product or collection URL replaces the discovered one. Any other pasted path, except the homepage, becomes "Your page" and is captured first (`apps/worker/src/pipeline/steps/discover-pages.ts:139-161`).
4. **Capture** each page on mobile and desktop: at most 12 page visits in 90 seconds (`CRAWL_BUDGET`, `packages/shared/src/constants.ts:203-213`). Per capture:
   - a DOM snapshot of up to 2,000 elements, plus full-page and above-the-fold screenshots;
   - the tracking requests sent while the page loaded;
   - an axe-core accessibility scan, on the mobile home, collection, product and pasted pages only (`apps/worker/src/browser/capture.ts:428-435`);
   - an 8-second popup watch on the first mobile page.
   - On Shopify the worker adds the product to the cart and captures the cart drawer when one opens. On other platforms nothing is added, so the cart checks report "not verifiable" (`apps/worker/src/pipeline/steps/capture-all.ts:146-150`).
5. **PageSpeed Insights** runs in parallel with the capture.
6. **Deterministic checks.** A check whose page could not be used (HTTP error, bot check, password page, empty cart) is "not verifiable" (`packages/checks/src/run.ts:75-79`).
7. **AI checks and personalisation.** The AI may reword a finding's title and explanation for the store; fix steps stay templates (ADR-006). The AI step has its own deadline inside the job limit.
8. **Score**, then 9. **evidence crops**, then 10. **save** and send the optional email.

The whole job is limited to 240 seconds. When the limit fires, the audit fails with `TIMEOUT` and nothing from the run is saved. **Partial:** saving partial results is Planned.

## 4. Check inventory

### 4.1 Counts

Counted by running the registry (§15). `docs/checks-catalog.md`, which CI keeps in step with the registry, gives the same totals. On 2 December (`8e01bcc`) the registry had 41 checks.

| Group                     | Count | Check IDs                                                                                                                                                                                       | Evidence                                                                                                  |
| ------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Registered                | 61    | All: 59 rule-based, 1 AI-judged, 1 hybrid                                                                                                                                                       | `packages/checks/src/registry.ts:69-139`                                                                  |
| Need a pasted page        | 5     | `landing.cta_above_fold`, `landing.product_links`, `landing.readability`, `landing.social_proof`, `landing.seo_basics`                                                                          | `registry.ts:70-75`; skipped without one: `packages/checks/src/run.ts:64-72`                              |
| Not scored                | 3     | `global.analytics_ga4`, `global.behaviour_analytics`, `global.ab_testing_ready` (category `measurement`)                                                                                        | `registry.ts:135-138`; weight 0: `packages/shared/src/scoring.ts:16-17`                                   |
| Shopify stores only       | 4     | `pdp.express_payments`, `pdp.subscribe_and_save`, `cart.express_checkout`, `aov.post_purchase_upsell`                                                                                           | `appliesTo: ['shopify']` in each check file; filter: `run.ts:33-38,70`                                    |
| Need a PageSpeed key      | 8     | `global.lcp_mobile`, `global.cls`, `global.inp_mobile`, `global.main_thread_blocking`, `global.render_blocking`, `global.image_delivery`, `global.third_party_cost`, `global.unused_javascript` | `apps/worker/src/pipeline/run-audit.ts:243-249`; `packages/checks/src/lib/psi-metric.ts`; `worker.yml:73` |
| Need an AI provider       | 2     | `home.value_prop_above_fold` (AI only); `pdp.description_structure` (rules first, AI only when the rules are inconclusive)                                                                      | `method` in each check file; `apps/worker/src/llm/stage.ts:37-70`                                         |
| Need a Shopify connection | 0     | No check reads the optional Shopify connection.                                                                                                                                                 | `packages/checks/src/context.ts:321-328`                                                                  |

### 4.2 What a normal audit runs

A normal audit is a store URL without a pasted page.

|                                        | Shopify store | Other platform |
| -------------------------------------- | ------------- | -------------- |
| Checks tried (61 − 5 pasted-page)      | 56            | 52             |
| Count toward the store score (− 3)     | 53            | 49             |
| Reported, never scored (`measurement`) | 3             | 3              |

- Of the checks tried, 8 need a PageSpeed key and 2 need an AI provider, or they report "not verifiable".
- Checks of a page that could not be captured or used are also "not verifiable". Outside Shopify, that includes the cart checks.
- Each report shows how many checks it could verify (`apps/web/src/components/report/strategy-sections.tsx:200`).
- With a pasted page, the 5 page checks run as well. They are scored on their own as "Your page" and never move the store score (`apps/worker/src/pipeline/steps/score.ts:11-15`; `apps/web/src/lib/report-data.ts:442`).

**Checks tried on a Shopify store without a pasted page, by category** (weights from `packages/shared/src/scoring.ts:8-18`; a weight of 0 means never scored):

| Category          | Weight | Checks |
| ----------------- | ------ | ------ |
| Product page      | 25     | 8      |
| Speed             | 15     | 9      |
| Trust             | 15     | 10     |
| Cart and checkout | 15     | 5      |
| AOV levers        | 10     | 8      |
| Navigation        | 10     | 7      |
| Mobile UX         | 10     | 6      |
| Measurement       | 0      | 3      |
| **Total**         |        | **56** |

The registry has 7 Mobile UX checks; one of them (`landing.readability`) belongs to the pasted page.

## 5. Scoring

Implemented in `packages/shared/src/scoring.ts`:

- A category score is a pass rate weighted by impact. Warnings earn half credit, and "not verifiable" findings leave the denominator.
- Findings below 0.7 confidence are labelled inferred ("Likely, please verify") and count at half weight.
- **Coverage gates:**
  - a category is scored only when at least 40% of its checks, and at least two (or all, if fewer), were verifiable;
  - the overall score needs scored categories carrying at least 50% of the total weight; otherwise there is none.
- Priority is impact × confidence ÷ effort. Quick wins are actionable findings with effort ≤ 2, and AOV picks are actionable findings tagged `aov`.
- Every pass, fail or warning must carry at least one piece of evidence (`packages/shared/src/schemas/check.ts:152`).

## 6. Report signals outside the check registry

| Signal               | What `main` does                                                                                                                                                                                                                                                 | Status                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| SEO                  | 9 signals (title, meta description, product schema, canonical, Open Graph, image alt text, language, `noindex`, heading structure) computed when the report is shown (`packages/analytics/src/site-signals.ts`). They are not stored as findings and not scored. | Partial. robots.txt, sitemap, duplicate-content and internal-link signals: Planned |
| Tracking             | 30 tools in 5 groups (`packages/shared/src/pixels.ts:24`), each reported as firing or only installed, from page code and network requests, including Shopify's sandboxed web pixels. More than one GA4, GTM or Meta ID is flagged.                               | Implemented                                                                        |
| Desktop speed        | Desktop PageSpeed results are fetched and stored with the audit, but no check or page reads them.                                                                                                                                                                | Partial                                                                            |
| Audience and markets | Audience hypotheses with confidence levels, and per-country market sections. Both are labelled "Available on paid plans" in the report.                                                                                                                          | Implemented                                                                        |
| Revenue estimates    | Shown only after the merchant enters their own metrics, using published uplift ranges attached to 11 checks (ADR-015).                                                                                                                                           | Implemented                                                                        |

## 7. Integrations

| Integration                | What `main` does                                                                                                                                                                                                                                                                                                                                                             | Status                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Shopify connection (#33)   | A signed-in merchant connects through OAuth (needs StoreLens app credentials), a pasted Admin API token, or a Dev Dashboard app's client credentials. Tokens are encrypted at rest. Orders are synced into a store snapshot. Optionally, StoreLens installs a pixel loader as a ScriptTag; the default scopes include `write_script_tags`. Audits do not use the connection. | Implemented. OAuth app credentials: Unverified                 |
| Store scans (#37)          | Scans any Shopify store's public catalogue, up to 5,000 products per scan, shows changes since the previous scan and exports CSV.                                                                                                                                                                                                                                            | Implemented                                                    |
| Analytics and demographics | `/app/[storeId]` dashboards show generated data for every store, labelled "Demo data" (`apps/web/src/lib/analytics.ts`). They sit behind `FEATURE_*` flags that are off in production unless set (`apps/web/src/lib/features.ts`).                                                                                                                                           | Partial: interface only, no real data. Flag values: Unverified |
| GA4 and Search Console     | Listed as "coming soon" in `apps/web/src/lib/services.ts`.                                                                                                                                                                                                                                                                                                                   | Planned                                                        |
| Other platforms            | Platform adapters reword fix guides for WooCommerce and other platforms (`packages/platform`). Audits of stores not detected as Shopify are limited (§4.2).                                                                                                                                                                                                                  | Partial                                                        |

## 8. Security controls

Controls that exist on `main`, at a high level. Their production configuration is Unverified.

- **Outbound requests:** the worker and the audit browser go through an SSRF guard that refuses private and internal addresses and pins DNS answers (`apps/worker/src/net/ssrf.ts`, #54). The web app has its own guarded fetch, and the image optimiser only loads images from allowed hosts.
- **Browser:** the audit browser runs with Chromium's sandbox by default.
- **Data:** row-level security on every table, enforced by a migration test. Shopify tokens are encrypted at rest.
- **Abuse limits:**
  - anonymous audits must pass Cloudflare Turnstile before anything is queued;
  - anonymous audits are limited to 3 per IP address per 24 hours, counted in Postgres (ADR-005);
  - lead and AI limits are counted in Postgres too.
- **Web:** security headers, including a Content-Security-Policy, HSTS and `frame-ancestors 'none'` (`apps/web/next.config.ts`).
- **Accounts:** roles are checked on the server, and new customer accounts wait for approval by default.
- **Payments:** Stripe webhook signatures are verified.
- **Privacy:** worker logs and Sentry events are redacted.
- **Repository:**
  - gitleaks scans pull requests and pushes to `main` with this repository's rules;
  - a pre-push hook refuses pushes to `main`.

## 9. Product surface and copy

| Item                            | Finding on `main`                                                                                                                                                                                                                                                                            | Status                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Check count on the landing page | "61+ Checks per audit" (`apps/web/src/app/page.tsx:160`) and "Five lenses, 61+ checks" (`page.tsx:320`) show the registry total plus "+". An audit without a pasted page tries at most 56 and scores at most 53.                                                                             | Overstated; copy fix Planned               |
| Check count in the FAQ          | Computed from the registry (`apps/web/src/components/landing/faq.tsx:4-11`): "56 … checks (plus 5 page checks …)". The 56 include 3 unscored tracking-readiness checks and 4 Shopify-only checks, and the page checks need a pasted page other than the homepage, a product or a collection. | Mostly accurate; wording fix Planned       |
| Check count in the README       | "CRO check library (60+ checks)" (`README.md:23`).                                                                                                                                                                                                                                           | Imprecise; fix Planned                     |
| Services list                   | "Shopify connection" is listed as coming soon although it exists (§7). "Online payments" is listed as coming soon while the Stripe code exists and its keys are Unverified.                                                                                                                  | Stale; fix Planned                         |
| FAQ: payments and admin access  | The payments answer is hard-coded as "coming soon". The admin-access answer describes the audit only, not the optional Shopify connection, which can install a pixel loader.                                                                                                                 | Stale; fix Planned                         |
| Landing analytics preview       | Labelled "Sample data · coming soon".                                                                                                                                                                                                                                                        | Implemented                                |
| Legal pages                     | Show placeholders while `NEXT_PUBLIC_LEGAL_*` are unset (`apps/web/src/lib/legal.ts:7-10`).                                                                                                                                                                                                  | Implemented. Production values: Unverified |
| Two customer workspaces         | `/dashboard` and `/account/*`, plus `/app/*` behind feature flags.                                                                                                                                                                                                                           | Partial                                    |
| `historyDays` plan limit        | Applied only to the dashboard's audit list (`apps/web/src/app/dashboard/page.tsx:32-37`), not to report pages, `/account/*` or `/app/*`.                                                                                                                                                     | Partial                                    |
| Dashboard "Issues to fix"       | Counts failing and warning findings of the latest audits, ignoring issues the merchant marked done (`FindingProgress`).                                                                                                                                                                      | Partial                                    |
| Target market                   | Required by the audit form, optional in the API (`packages/shared/src/schemas/api.ts:14-19`).                                                                                                                                                                                                | Inconsistent                               |
| Unused data model               | No reads or writes found by search: `AuditSchedule`, `Experiment`, `Insight`, `ProductAuditRow`, `Organization.whiteLabel`, and audits of kind `deep`.                                                                                                                                       | Planned (use or remove)                    |
| Sign-in log                     | Sign-ups, confirmations, sign-ins and failed sign-ins are recorded (`AuthEvent`) and shown to admins. Admin actions are not recorded.                                                                                                                                                        | Partial                                    |
| Not built                       | Audit comparison, scheduled audits and alerts, teams, API keys, affiliates, a bonus-credit ledger, database feature flags, white-label reports.                                                                                                                                              | Planned                                    |
| ADR-008                         | Still describes Claude-only model selection; the code now supports the free chain in the worker and Google, Groq and Anthropic in the web app.                                                                                                                                               | Stale; update Planned                      |

## 10. Performance and code quality

- **Report page:** the report loads once per view, and metadata uses a cached access check (#47). Implemented.
- **Home page:** still `force-dynamic` (`apps/web/src/app/page.tsx:119`), and the landing page imports chart components from `@storelens/ui` (recharts). Bundle size was not measured. Partial.
- **Admin billing overview:** loads every subscription to compute monthly revenue in memory (`apps/web/src/lib/admin-billing.ts`). An aggregate query is Planned.
- **Usage counts:** `usageSince` loads one user's audits for one period and counts them in memory. Acceptable at the current scale.
- **Size and duplication:** `apps/web/src/components/admin/forms.tsx` has 759 lines. Dates are formatted inline in many pages; `apps/web/src/lib/dates.ts` only does date arithmetic. Consolidation is Planned.

## 11. Testing

CI run `48335268986` on `517df0e` (§15):

- **"Lint, typecheck, test":** 720 tests passed in 7 packages: checks 208, worker 134, shared 132, web 125, analytics 85, db 27 and platform 9.
- **End-to-end:** 23 passed and 19 skipped, each skipped by its own condition (for example, the email-gate test needs a local mail catcher).
  - The suite runs in a mobile and a desktop browser project. It covers the anonymous audit flow from URL to report, cached audits with the share and print pages, the anonymous rate limit, the image optimiser's host rule, the sign-in requirement for store scans, and the responsive layout.

| Gap                   | Finding on `main`                                                                                                                                                                                                                                                                                                | Status  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| API route tests       | 47 route handlers. One is called by a unit test (`/api/health`) and six by the end-to-end suite (`/api/audits`, `/api/audits/[id]`, `/api/audits/[id]/pdf`, `/api/e2e/share-token/[id]`, `/api/scans`, `/api/scans/[id]/csv`). No account, admin, auth, billing, Shopify or Stripe route has a route-level test. | Planned |
| Billing               | Billing rules are tested as pure functions only (`packages/shared/test/billing.test.ts`), not checkout, the webhook, plan requests or refunds.                                                                                                                                                                   | Partial |
| Email gate end-to-end | The email-gate test (confirmation email, full report, PDF) runs only with a local mail catcher, so it is skipped in CI.                                                                                                                                                                                          | Partial |
| Security tests        | The worker's SSRF guard and the image optimiser's host rule are tested. Other security test gaps are tracked privately.                                                                                                                                                                                          | Partial |

## 12. Work in review (not on `main`)

- **In review (PR #55), queue recovery (ADR-016):** Postgres becomes the record of audits that still need a worker. A reconciler re-creates lost jobs, heartbeats and run fencing stop a stale worker from writing, and an audit can wait up to 24 hours instead of 10 minutes. It includes an additive migration.
- **In review (PR #59), account identity:** the header account menu shows the person's name, a role badge for staff and their username, never the email address.
- **In review (PR #52), CI:** skips CI for pull requests that change only docs, drops the second run after a merge, and adds a manual trigger, with matching changes to the secret-scan workflow and the docs.

## 13. Roadmap: StoreLens Master SRS phases

The approved StoreLens Master SRS is not in this repository. On 9 December, `docs/`, the ADRs and every Markdown file on every branch were searched for it. This section therefore uses the SRS phase names only and does not restate the scope of any phase.

- Everything in Phases 1 to 6 is **Planned, not implemented**.
- "Groundwork on `main`" lists existing code that may relate to a phase. That link is our reading of the phase name, not the SRS text.

### Phase 0 — Trustworthy CRO Intelligence Foundation

**What exists on `main`:**

- **Implemented:**
  - evidence-backed findings, "not verifiable" instead of guesses, and observed vs inferred labels;
  - 61 registered checks and coverage-gated scoring (§4, §5);
  - the on-demand worker with dispatch alerts, Sentry and `/api/health`;
  - the security controls in §8;
  - US-dollar display.
- **Partial:** queue reliability, timeout handling, copy accuracy, route tests, desktop speed data and SEO depth.

**Gaps found in this assessment (Planned unless marked):**

1. **Reliability:**
   - queue recovery from Postgres (In review, #55);
   - save partial results when the job limit fires.
2. **Accuracy depth:**
   - use the desktop PageSpeed data;
   - SEO indexability (robots.txt, sitemap) as stored findings;
   - navigation depth, search quality and broken links;
   - information hierarchy and media quality.
3. **Truthful copy (§9):**
   - the landing page's check count, the services list, the FAQ and the README;
   - `historyDays` everywhere, and "Issues to fix" that leaves out issues marked done;
   - update ADR-008.
4. **Tests:**
   - route tests on real Postgres for billing, the Stripe webhook, admin, account, auth and Shopify routes;
   - the email-gate test in CI.
5. **Owner configuration** (Unverified from the code):
   - production keys (PageSpeed, AI, Stripe, Turnstile);
   - the legal details;
   - the `main` ruleset described in `AGENTS.md`.
6. **Security work** is tracked privately (`SECURITY.md`).

### Phases 1 to 6

| Phase                                     | Status                   | Groundwork on `main` (inferred link)                                                                                                                                            |
| ----------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 — CRO Action Intelligence         | Planned, not implemented | Prioritised findings (impact × confidence ÷ effort), quick wins, templated fix guides, a merchant checklist, the growth plan, revenue estimates from the merchant's own metrics |
| Phase 2 — eCommerce Business Intelligence | Planned, not implemented | Shopify order sync and store snapshot (#33); `/app` analytics and demographics screens on demo data, behind flags                                                               |
| Phase 3 — Marketing Intelligence          | Planned, not implemented | The tracking audit (30 tools); market playbooks and per-country report sections                                                                                                 |
| Phase 4 — Predictive Intelligence         | Planned, not implemented | None found. Revenue figures are estimates from published ranges, not predictions                                                                                                |
| Phase 5 — Executive Decision Intelligence | Planned, not implemented | The AI brief for one audit (`/api/ai/brief`)                                                                                                                                    |
| Phase 6 — Platform Expansion              | Planned, not implemented | Platform detection, limited audits of other platforms, WooCommerce and generic fix-guide wording (`packages/platform`)                                                          |

### Backlog not yet placed in an SRS phase

All **Planned, not implemented**. The owner decides where each item belongs.

- Audit-to-audit comparison; scheduled audits (the model exists) with score-drop alerts; a competitor audit comparison building on store scans.
- Plans and entitlements, a bonus-audit ledger, grace periods and failed-payment notices.
- An affiliate programme: commissions only from confirmed payments, reversed on refund, with payouts approved by hand.
- An admin console: a per-job queue view, database feature flags, a maintenance mode, and a log of admin actions.
- Performance and consolidation: a static home page, no charts on the landing page, aggregate admin queries, shared date formatting, smaller admin forms, and the unused models used or removed.

## 14. Operational notes

- Supabase Free keeps no automatic backups (`AGENTS.md`), so export the affected tables before any risky data change (`docs/DEPLOY.md`).
- Migration folder names on `main` run ahead of the calendar; the newest is `20261217000000_ai_usage`. A folder that `prisma migrate dev` creates today would sort before it, so give a new folder a name that sorts last.
- The external services and their free tiers are listed in `docs/DEPLOY.md`; this assessment did not re-check them. The ECB reference-rate feed needs no key; cite the ECB as the source.

## 15. How to reproduce the numbers

```sh
# Check metadata: id, category, page, method, platforms (run in packages/checks)
cat > .tmp.ts <<'EOF'
import { ALL_CHECKS } from './src/registry';
for (const c of ALL_CHECKS) console.log([c.id, c.category, c.pageType, c.method, c.appliesTo.join(',')].join('\t'));
EOF
npx tsx .tmp.ts; rm .tmp.ts

# Checks at the 2 December commit (41)
git show 8e01bcc:packages/checks/src/registry.ts | sed -n '/const REGISTERED/,/^];/p' | grep -cE '^\s+[a-zA-Z]+,\s*$'

# Tracking tools (30): PIXELS in packages/shared/src/pixels.ts
# API route handlers (47)
find apps/web/src/app/api -name route.ts | wc -l

# Test counts
gh run view 48335268986 --log | grep -E 'RUN |Tests |passed|skipped'
```

## 16. Limitations

- No production system, configuration or data was inspected. Everything marked Unverified needs a check in Vercel, GitHub, Supabase or Stripe.
- Statuses come from reading the code and one CI run. Features were not exercised by hand.
- "No reads or writes found" means none were found by searching the code.
- The SRS was not available, so the roadmap uses phase names only.
