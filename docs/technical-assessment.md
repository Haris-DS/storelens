# StoreLens technical assessment

- **Verified against:** `main` at `fbf01e1` (10 December 2026), which includes pull requests up to #63. Every statement was re-checked in the code on `main`, not in other documents.
- **Production:** the web app in production is the Vercel deployment of `22bcc1f`, made on 9 December 2026. Nothing merged after `22bcc1f` is live in the web app: #58, #63, #59 and #60 are on `main` only. The worker workflow checks out `main` each time it runs, and no worker or check code has changed since `22bcc1f`.
- **History:** first written on 2 December 2026 against `8e01bcc`, then updated against `f7c62d0` (8 December) and `517df0e` (9 December). This revision replaces that text.
- **Method:** reading the code, running the check registry with `tsx`, `grep`, the CI run on `fbf01e1`, the public logs of two scheduled worker runs, and the repository's ruleset and security settings read with `gh api`. Every number comes from the code or from a command in §15.
- **Status labels:**
  - **Implemented:** in the code on `main`, with a file path. On `main` does not mean live (see Production above).
  - **Partial:** in the code on `main`, with the gap named.
  - **Planned:** not on `main`. "In review (#n)" means an open pull request holds the change.
  - **Unverified:** could not be confirmed, usually production configuration that neither the code nor a public log shows.
- **Security:** this public document names the controls that exist, at a high level only. Vulnerabilities and review findings are handled privately (`SECURITY.md`).

## 1. Summary

- The architecture is sound, and no rewrite is justified. The work ahead is accuracy, reliability, tests and truthful copy.
- The registry has **61 checks**, but no audit runs all 61 and scores them:
  - A store audit without a pasted page tries at most **56**.
  - At most **53** of them count toward the store score.
  - How many are actually verified depends on the store, the captures and the configured keys (§4). The worker runs of 9 and 10 December logged that no PageSpeed key is set, so in that configuration the 8 PageSpeed checks report "not verifiable" (§4.2).
- On `main`, Redis holds the only copy of a queued job. An audit still queued or running 10 minutes after it was created fails as `STALLED`, and an audit that hits the 240-second job limit saves nothing. Queue recovery is **Planned**, in review (#55).
- On `main`, the landing page now presents 61 as the size of the check library, not as checks per audit, and the FAQ says "up to 56" (#60). The production build (`22bcc1f`) still has "61+ Checks per audit", which overstates what an audit runs, until `main` is deployed (§9).
- Since 11 December, a GitHub ruleset protects `main`: pull requests and the three CI checks are required, and force pushes and deletion are blocked (§8).
- The StoreLens Master SRS is not in this repository. §13 uses its phase names only, and every phase after Phase 0 is Planned.

## 2. Architecture and deployment

| Component              | What `main` does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Monorepo               | pnpm and Turborepo (`pnpm-workspace.yaml`, `turbo.json`): `apps/web`, `apps/worker`, `packages/{analytics,checks,db,platform,shared,ui}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **Implemented**                                                                                   |
| Web app                | Next.js 16, React 19, Tailwind 4 (`apps/web/package.json`). The production build applies pending migrations first (`apps/web/vercel.json`, `scripts/vercel-migrate.mjs`; only when `VERCEL_ENV=production`, with `prisma migrate deploy`).                                                                                                                                                                                                                                                                                                                                                                   | **Implemented**. Hosting plan and region: **Unverified**                                          |
| Audit worker           | BullMQ and Playwright Chromium in GitHub Actions (`.github/workflows/worker.yml`, ADR-014). The web app dispatches the workflow when it queues an audit or PDF job (`apps/web/src/lib/queue.ts:85-104`), and a schedule asks for a daily run at 04:05 UTC. Two audits at a time. It exits after 30 seconds idle and stops taking jobs after 50 minutes. It runs only from `main` of this repository and only when the repository variable `WORKER_ENABLED` is `true`. The scheduled runs of 9 and 10 December ran the job, so the variable is set; GitHub started them at 17:48 and 19:29 UTC, not at 04:05. | **Implemented**                                                                                   |
| Queue                  | BullMQ on Redis, the only record of a queued job. An audit still queued or running 10 minutes after creation (`STALE_AUDIT_MS`, `packages/shared/src/constants.ts:223`) is failed as `STALLED` the next time its status is read (`apps/web/src/lib/audits.ts:318-334`), and the worker then skips it (`apps/worker/src/pipeline/run-audit.ts:100-102`).                                                                                                                                                                                                                                                      | **Partial**. Recovery from Postgres: **Planned**, in review (#55). Redis provider: **Unverified** |
| Database               | Postgres through Prisma 7: 26 models and 20 migrations (`packages/db/prisma/`). Row-level security is enabled on every table, which closes them to Supabase's Data API; `packages/db/test/rls.test.ts` fails if a new table does not enable it.                                                                                                                                                                                                                                                                                                                                                              | **Implemented**                                                                                   |
| Object storage         | S3-compatible storage for screenshots, evidence crops and capture JSON (`apps/worker/src/services/storage.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | **Implemented**. Provider: **Unverified**                                                         |
| Auth and accounts      | Supabase Auth: email and password, and magic links (`apps/web/src/app/api/auth/`). Roles `user`, `admin` and `superadmin` are checked on the server (`apps/web/src/lib/auth.ts`). New customer accounts wait for admin approval by default (`packages/shared/src/billing.ts:84`). On `main` only: the header account menu shows the name, a role badge for staff and the username, never the email (`apps/web/src/lib/identity.ts`, #59), and staff can save their profile without a store URL (`apps/web/src/lib/profile.ts`, #63).                                                                         | **Implemented**                                                                                   |
| Plans and entitlements | Three plans (`basic`, `premium`, `ultra`) with limits (audits per month, stores per period, history days) and feature switches (PDF export, demographics, markets, revenue estimates). Admins edit them, and they are stored in Postgres (`packages/shared/src/billing.ts`, `apps/web/src/lib/billing.ts`). A new account can start a trial on a configurable plan. Audit and store limits are enforced when an audit is created (`apps/web/src/lib/audits.ts:70-81`).                                                                                                                                       | **Implemented**                                                                                   |
| AI in the worker       | `LLM_PROVIDER` selects Anthropic (the code default), Gemini, a free chain (Gemini, then OpenRouter, then Groq) or `mock` (`apps/worker/src/env.ts:35`, `apps/worker/src/llm/stage.ts:37-70`). The workflow uses the repository variable `LLM_PROVIDER` when it is set, else the free chain when a free key is set, else `mock`, and the AI-judged checks are then "not verifiable" (`worker.yml:53`). AI spend is capped per audit (`LLM_MAX_COST_CENTS_PER_AUDIT`, default 10 cents). The worker runs of 9 and 10 December used the free chain.                                                             | **Implemented**. Which free keys are set: **Unverified**                                          |
| AI in the web app      | Report chat, sales chat and the audit brief (`apps/web/src/app/api/ai/`) use `AI_PROVIDER` when it is set and configured, else the first configured of Google, Groq and Anthropic (`apps/web/src/lib/ai/provider.ts`), with a daily budget counted in Postgres (`apps/web/src/lib/ai/budget.ts`).                                                                                                                                                                                                                                                                                                            | **Implemented**. Which keys are set: **Unverified**                                               |
| Speed data             | Google PageSpeed Insights for the home and product pages, mobile and desktop, when `PAGESPEED_API_KEY` is set (`apps/worker/src/services/psi.ts:154-171`). The worker runs of 9 and 10 December logged that the key is not set.                                                                                                                                                                                                                                                                                                                                                                              | **Implemented** in code; not configured in the worker runs observed                               |
| Payments               | Stripe Checkout, the billing portal, a signature-checked webhook that records each event once (`StripeEvent`), admin refunds, and a request-and-approve path for plans without Stripe (`apps/web/src/lib/stripe.ts`, `apps/web/src/app/api/stripe/webhook/route.ts`, `apps/web/src/app/api/account/plan-request/route.ts`).                                                                                                                                                                                                                                                                                  | **Implemented**. Stripe keys: **Unverified**                                                      |
| Currency               | Amounts shown in US dollars at the European Central Bank's daily reference rates (`apps/web/src/lib/fx.ts`). Billing amounts are never converted (ADR-017).                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **Implemented**                                                                                   |
| Email                  | Through Resend when its key is set: a "report ready" email from the worker (`apps/worker/src/services/email.ts`) and a new-lead notice to the team from the web app (`apps/web/src/lib/email.ts`).                                                                                                                                                                                                                                                                                                                                                                                                           | **Implemented**. Key: **Unverified**                                                              |
| Observability          | Sentry in the web app and the worker, with redaction. `/api/health` checks the database and Redis (`apps/web/src/lib/health.ts`). The admin overview shows worker dispatch failures, the queue backlog, stuck audits and the retention status (`apps/web/src/components/admin/worker-status.tsx`, `apps/web/src/app/admin/page.tsx`).                                                                                                                                                                                                                                                                        | **Implemented**                                                                                   |
| Retention              | A daily clean-up job (`apps/worker/src/jobs/maintenance.ts`). `RETENTION_MODE=report` (the default) counts what is due and deletes nothing; `delete` deletes it. The worker runs of 9 and 10 December ran in `delete` mode.                                                                                                                                                                                                                                                                                                                                                                                  | **Implemented**                                                                                   |
| CI                     | "Lint, typecheck, test" (format, lint, typecheck, unit and integration tests against Postgres, check catalogue up to date) and "End-to-end (web + worker + fixture store)" against Postgres and Redis, on pull requests and pushes to `main` (`.github/workflows/ci.yml`). "Secret scan (gitleaks)" on pull requests, pushes to `main` and by hand (`.github/workflows/secret-scan.yml`). Dependabot (`.github/dependabot.yml`).                                                                                                                                                                             | **Implemented**                                                                                   |
| Legacy files           | `render.yaml` (Render) and `apps/worker/Dockerfile` remain for a future container host (`docs/DEPLOY.md`). The deployment runs the worker in GitHub Actions instead (ADR-014), and ADR-003 (Railway) is amended by ADR-013 and ADR-014.                                                                                                                                                                                                                                                                                                                                                                      | **Implemented**, not used by the deployment                                                       |

## 3. Audit pipeline

**Implemented** in `apps/worker/src/pipeline/run-audit.ts`:

1. **Validate the URL** with the worker's SSRF guard.
2. **Detect the platform** through the audit browser (ADR-012). Stores not detected as Shopify get a "limited audit".
3. **Discover pages**, following robots.txt (ADR-010). `/checkout`, `/admin` and `/account` are never fetched (`apps/worker/src/services/robots.ts:15`).
   - Pages: the homepage, one collection, one product and the cart. On Shopify the product is the first from the best-selling sort, else the first available product with images from `/products.json` (`apps/worker/src/pipeline/steps/discover-pages.ts:215-262`).
   - A pasted product or collection URL replaces the discovered one. Any other pasted path, except the homepage, becomes "Your page" and is captured first (`discover-pages.ts:139-161`).
4. **Capture** each page on mobile and desktop: at most 12 page visits in 90 seconds (`CRAWL_BUDGET`, `packages/shared/src/constants.ts:203-213`; `apps/worker/src/pipeline/steps/capture-all.ts:66`). Per capture:
   - a DOM snapshot of up to 2,000 elements, plus full-page and above-the-fold screenshots;
   - the tracking requests sent while the page loaded;
   - an axe-core accessibility scan, on the mobile home, collection, product and pasted pages only, and only while more than 25 seconds of the crawl budget remain (`apps/worker/src/browser/capture.ts:427-436`);
   - an 8-second popup watch on the first mobile page, when more than 60 seconds remain (`capture-all.ts:49,95`).
   - On Shopify the worker adds the product to the cart and captures the cart drawer when one opens. On other platforms nothing is added, so the cart checks report "not verifiable" (`capture-all.ts:140-155`).
5. **PageSpeed Insights** runs in parallel with the capture, only when the key is set (`run-audit.ts:241-249`).
6. **Deterministic checks.** A check whose page could not be used (HTTP error, bot check, password page, empty cart) is "not verifiable" (`packages/checks/src/run.ts:75-79`).
7. **AI checks and personalisation.** The AI may reword a finding's title and explanation for the store; fix steps stay templates (ADR-006). The AI step has its own deadline inside the job limit.
8. **Score**, then 9. **evidence crops**, then 10. **save** and send the optional email.

The whole job is limited to 240 seconds (`constants.ts:212`). When the limit fires, the audit fails with `TIMEOUT` and nothing from the run is saved (`run-audit.ts:133-143`). Saving partial results is **Planned**.

## 4. Check inventory

### 4.1 Counts

Counted by running the registry (§15). `docs/checks-catalog.md`, which CI keeps in step with the registry, gives the same totals. On 2 December (`8e01bcc`) the registry had 41 checks.

| Group                     | Count | Check IDs                                                                                                                                                                                       | Evidence                                                                                                  |
| ------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Registered                | 61    | All: 59 rule-based, 1 AI-judged, 1 hybrid                                                                                                                                                       | `packages/checks/src/registry.ts:69-139`                                                                  |
| Need a pasted page        | 5     | `landing.cta_above_fold`, `landing.product_links`, `landing.readability`, `landing.social_proof`, `landing.seo_basics`                                                                          | `registry.ts:70-75`; skipped without one: `packages/checks/src/run.ts:64-72`                              |
| Not scored                | 3     | `global.analytics_ga4`, `global.behaviour_analytics`, `global.ab_testing_ready` (category `measurement`)                                                                                        | `registry.ts:135-138`; weight 0: `packages/shared/src/scoring.ts:16-17`                                   |
| Shopify stores only       | 4     | `pdp.express_payments`, `pdp.subscribe_and_save`, `cart.express_checkout`, `aov.post_purchase_upsell`                                                                                           | `appliesTo: ['shopify']` in each check file; filter: `run.ts:34-38,70`                                    |
| Need a PageSpeed key      | 8     | `global.lcp_mobile`, `global.cls`, `global.inp_mobile`, `global.main_thread_blocking`, `global.render_blocking`, `global.image_delivery`, `global.third_party_cost`, `global.unused_javascript` | `apps/worker/src/pipeline/run-audit.ts:243-249`; `packages/checks/src/lib/psi-metric.ts`; `worker.yml:73` |
| Need an AI provider       | 2     | `home.value_prop_above_fold` (AI only); `pdp.description_structure` (rules first, AI only when the rules are inconclusive)                                                                      | `method` in each check file; `apps/worker/src/llm/stage.ts:37-70`                                         |
| Need a Shopify connection | 0     | No check reads the optional Shopify connection.                                                                                                                                                 | `CheckContextInput`, `packages/checks/src/context.ts:321-328`                                             |

### 4.2 What a normal audit runs

A normal audit is a store URL without a pasted page.

|                                        | Shopify store | Other platform |
| -------------------------------------- | ------------- | -------------- |
| Checks tried (61 − 5 pasted-page)      | 56            | 52             |
| Count toward the store score (− 3)     | 53            | 49             |
| Reported, never scored (`measurement`) | 3             | 3              |

- Of the checks tried, 8 need a PageSpeed key and 2 need an AI provider, or they report "not verifiable".
- With the configuration of the worker runs of 9 and 10 December (no PageSpeed key), at most 45 of the 53 scored checks can be verified on a Shopify store. `global.page_weight` still runs from the captures.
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

**Implemented** in `packages/shared/src/scoring.ts`:

- A category score is a pass rate weighted by impact. Warnings earn half credit, and "not verifiable" findings leave the denominator.
- Findings below 0.7 confidence are labelled inferred ("Likely, please verify") and count at half weight.
- **Coverage gates:**
  - a category is scored only when at least 40% of its checks, and at least two (or all, if fewer), were verifiable;
  - the overall score needs scored categories carrying at least 50% of the total weight; otherwise there is none.
- Priority is impact × confidence ÷ effort. Quick wins are actionable findings with effort ≤ 2, and AOV picks are actionable findings tagged `aov`.
- Every pass, fail or warning must carry at least one piece of evidence (`packages/shared/src/schemas/check.ts:152`).

## 6. Report signals outside the check registry

| Signal               | What `main` does                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| SEO                  | 9 signals (title, meta description, product schema, canonical, Open Graph, image alt text, language, `noindex`, heading structure), computed from the stored captures when the report is shown (`packages/analytics/src/site-signals.ts`, called from `apps/web/src/lib/audience.ts:244`). They are not stored as findings and never count toward the store score, but they give the report a separate SEO lens score (`packages/analytics/src/lenses.ts:124-130`). | **Partial**. robots.txt, sitemap, duplicate-content and internal-link signals: **Planned** |
| Tracking             | 30 tools in 5 groups (`packages/shared/src/pixels.ts:24`), each reported as firing or only installed, from page code and network requests, including Shopify's sandboxed web pixels (`packages/analytics/src/pixel-audit.ts`). More than one GA4, GTM or Meta ID is flagged. The analytics checks also give an "Analytics & tracking" lens score (`lenses.ts:111-117`).                                                                                             | **Implemented**                                                                            |
| Desktop speed        | Desktop PageSpeed results are fetched and stored with the audit (`Audit.psi`), but the speed checks read only the mobile results (`packages/checks/src/lib/psi-metric.ts:30-35`), and no page reads them.                                                                                                                                                                                                                                                           | **Partial**                                                                                |
| Audience and markets | Audience hypotheses with confidence levels, and per-country market sections. They are shown when the owner's plan includes the `demographics` or `markets` feature; otherwise a locked section says "Available on paid plans" (`apps/web/src/components/report/report-view.tsx:245-267`).                                                                                                                                                                           | **Implemented**                                                                            |
| Revenue estimates    | Shown only after the merchant enters their own metrics (`apps/web/src/app/api/stores/[id]/metrics/route.ts`) and only on plans with the revenue-estimates feature, using published uplift ranges attached to 11 checks (`packages/checks/src/lib/uplift.ts`, ADR-015).                                                                                                                                                                                              | **Implemented**                                                                            |

## 7. Integrations and tools

| Integration                | What `main` does                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Shopify connection (#33)   | A signed-in merchant connects through OAuth (needs StoreLens app credentials), a pasted Admin API token, or a Dev Dashboard app's client credentials. Tokens are encrypted at rest. Orders are synced into a store snapshot. Optionally, StoreLens installs a pixel loader as a ScriptTag; the default scopes include `write_script_tags` (`apps/web/src/lib/shopify.ts`, `apps/web/src/lib/env.ts:47`, `apps/web/src/app/api/shopify/`). Audits do not use the connection. | **Implemented**. OAuth app credentials: **Unverified**                 |
| Store scans (#37)          | Scans any Shopify store's public catalogue for signed-in users, up to 5,000 products per scan, shows changes since the previous scan and exports CSV (`apps/web/src/lib/store-scan.ts`, `apps/web/src/app/api/scans/`).                                                                                                                                                                                                                                                     | **Implemented**                                                        |
| Theme detector             | A free public tool that names the theme and version of a Shopify store (`apps/web/src/app/tools/shopify-theme-detector/page.tsx`, `apps/web/src/app/api/tools/theme-detect/route.ts`, `packages/shared/src/shopify-theme.ts`).                                                                                                                                                                                                                                              | **Implemented**                                                        |
| Analytics and demographics | `/app/[storeId]` dashboards show generated data for every store, labelled "Demo data" (`apps/web/src/lib/analytics.ts`). They sit behind `FEATURE_*` flags that are off in production unless set (`apps/web/src/lib/features.ts`).                                                                                                                                                                                                                                          | **Partial**: interface only, no real data. Flag values: **Unverified** |
| GA4                        | Listed as "GA4 integration", coming soon, in `apps/web/src/lib/services.ts:65`. No integration code.                                                                                                                                                                                                                                                                                                                                                                        | **Planned**                                                            |
| Search Console             | No integration code, and not listed in the services list. Only the text of one check (`landing.seo_basics`) suggests measuring in Search Console.                                                                                                                                                                                                                                                                                                                           | **Planned**                                                            |
| Other platforms            | Platform adapters reword fix guides for WooCommerce and other platforms (`packages/platform`). Audits of stores not detected as Shopify are limited (§4.2).                                                                                                                                                                                                                                                                                                                 | **Partial**                                                            |

## 8. Security controls

Controls that exist on `main` and in the repository settings, at a high level. Production keys are **Unverified** unless stated.

- **Outbound requests:** the worker and the audit browser go through an SSRF guard that refuses private and internal addresses and pins DNS answers (`apps/worker/src/net/ssrf.ts`, #54). The web app has its own guarded fetch (`apps/web/src/lib/safe-fetch.ts`), and the image optimiser serves local images only (`apps/web/next.config.ts`).
- **Browser:** the audit browser runs with Chromium's sandbox by default (`BROWSER_SANDBOX`, `apps/worker/src/env.ts:80`). The worker run of 10 December started it with the sandbox.
- **Data:** row-level security on every table, enforced by a migration test (`packages/db/test/rls.test.ts`). Shopify tokens are encrypted at rest (`apps/web/src/lib/shopify.ts`).
- **Abuse limits:**
  - anonymous audit requests are verified with Cloudflare Turnstile before anything is queued (`apps/web/src/app/api/audits/route.ts`, `apps/web/src/lib/turnstile.ts`);
  - audit requests are limited per IP address, per anonymous IP per day (3) and per account per day, counted in Postgres (`packages/shared/src/rate-limit.ts`, ADR-005);
  - lead submissions are limited per IP address per day, counted in Postgres (`apps/web/src/app/api/leads/route.ts`);
  - AI features have a daily budget counted in Postgres (`apps/web/src/lib/ai/budget.ts`);
  - sign-in, sign-up, password reset, magic-link, AI, store-scan and theme-detector requests have request-rate limits (`apps/web/src/lib/memory-rate-limit.ts`).
- **Web:** security headers, including a Content-Security-Policy, HSTS and `frame-ancestors 'none'` (`apps/web/next.config.ts`).
- **Accounts:** roles are checked on the server, and new customer accounts wait for approval by default.
- **Webhooks:** Stripe webhook signatures and Shopify webhook HMACs are verified (`apps/web/src/app/api/stripe/webhook/route.ts`, `apps/web/src/app/api/shopify/webhooks/route.ts`).
- **Privacy:** worker logs (`LOG_REDACT`) and Sentry events (`apps/web/src/lib/sentry-privacy.ts`) are redacted, and contact details typed into the AI assistants are replaced with placeholders before the model is called (`apps/web/src/lib/ai/contact-redaction.ts`).
- **Repository:**
  - gitleaks scans pull requests and pushes to `main` with this repository's rules (`.github/workflows/secret-scan.yml`);
  - GitHub secret scanning, push protection and Dependabot security updates are on;
  - a pre-push hook refuses pushes to `main` (`.githooks/pre-push`);
  - since 11 December, the ruleset "Protect main" applies to `main` with no bypass: changes need a pull request with every review thread resolved, the three CI checks must pass on a branch that is up to date, and force pushes and deletion are blocked. The ruleset does not count approving reviews; the owner's approval of each merge is a rule in `AGENTS.md`. Auto-merge is allowed in the repository settings. `AGENTS.md` and `docs/DEPLOY.md` still describe the ruleset as not enabled.

## 9. Product surface and copy

| Item                            | Finding on `main`                                                                                                                                                                                                                                                                                                                                                        | Status                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Check count on the landing page | "61 Checks in the audit library" (`apps/web/src/app/page.tsx:160`) and "Five lenses, 61 checks" (`page.tsx:320`) describe the registry, not one audit; a test refuses "per audit" and "61+" (`apps/web/test/check-count-copy.test.ts`, #60). The production build (`22bcc1f`) still has "61+ Checks per audit".                                                          | **Implemented** on `main`, not live                |
| Check count in the FAQ          | Computed from the registry (`apps/web/src/components/landing/faq.tsx:4-11`): "up to 56 checks … (a few apply only to Shopify stores, and tracking readiness is reported but not scored), plus 5 page checks when you paste a specific page" (#60). The page checks need a pasted page other than the homepage, a product or a collection, which the answer does not say. | **Partial**: on `main`, not live                   |
| Check count in the README       | "runs 60+ deterministic and AI-assisted checks" (`README.md:3`) and "CRO check library (60+ checks)" (`README.md:23`).                                                                                                                                                                                                                                                   | **Partial**: imprecise. Fix: **Planned**           |
| Services list                   | "Shopify connection" is listed as coming soon although it exists (§7). "Online payments" is listed as coming soon while the Stripe code exists and its keys are Unverified (`apps/web/src/lib/services.ts:58-88`).                                                                                                                                                       | **Partial**: stale. Fix: **Planned**               |
| FAQ: payments and admin access  | The payments answer says online card payments are coming soon (`faq.tsx:34-35`). The admin-access answer describes the audit only, not the optional Shopify connection, which can install a pixel loader (`faq.tsx:14-15`).                                                                                                                                              | **Partial**: stale. Fix: **Planned**               |
| Landing analytics preview       | Labelled "Sample data · coming soon" (`apps/web/src/components/landing/analytics-preview.tsx:46`).                                                                                                                                                                                                                                                                       | **Implemented**                                    |
| Legal pages                     | Show placeholders while `NEXT_PUBLIC_LEGAL_*` are unset (`apps/web/src/lib/legal.ts:7-10`).                                                                                                                                                                                                                                                                              | **Implemented**. Production values: **Unverified** |
| Two customer workspaces         | `/dashboard` and `/account/*`, plus `/app/*` behind feature flags (`apps/web/src/app/{dashboard,account,app}`).                                                                                                                                                                                                                                                          | **Partial**                                        |
| `historyDays` plan limit        | Applied to the dashboard's audit list (`apps/web/src/app/dashboard/page.tsx:32-37`). Report pages, `/account/*` and `/app/*` do not apply it.                                                                                                                                                                                                                            | **Partial**                                        |
| Dashboard "Issues to fix"       | Counts failing and warning findings of the latest audit of each store (`dashboard/page.tsx:43-59`), including issues the merchant has marked done (`FindingProgress` is not read).                                                                                                                                                                                       | **Partial**                                        |
| Target market                   | Required by the audit form (`apps/web/src/components/audit-form.tsx:116,130`), optional in the API (`packages/shared/src/schemas/api.ts:13-19`).                                                                                                                                                                                                                         | **Partial**: inconsistent                          |
| Unused data model               | No reads or writes found by search: `AuditSchedule`, `Experiment`, `Insight`, `ProductAuditRow`, `Organization.whiteLabel`, and audits of kind `deep` (`packages/db/prisma/schema.prisma`).                                                                                                                                                                              | **Planned** (use or remove)                        |
| Sign-in log                     | Sign-ups, confirmations, sign-ins and failed sign-ins are recorded (`AuthEvent`, `apps/web/src/lib/auth-events.ts`) and shown to admins. Admin actions are not recorded.                                                                                                                                                                                                 | **Partial**                                        |
| Not built                       | Audit comparison, scheduled audits and alerts, teams, API keys, affiliates, a bonus-audit ledger, database feature flags, white-label reports.                                                                                                                                                                                                                           | **Planned**                                        |
| ADR-008                         | Still describes Claude-only model selection (`docs/adr/ADR-008-models.md`); the code now supports the free chain in the worker and Google, Groq and Anthropic in the web app.                                                                                                                                                                                            | **Partial**: stale. Update: **Planned**            |

## 10. Performance and code quality

- **Report page:** the report loads once per view, and metadata shares a cached access check (`reportAccess`, `apps/web/src/lib/report.ts:32`, #47). **Implemented**.
- **Home page:** still `force-dynamic` (`apps/web/src/app/page.tsx:119`), and the landing page imports chart components from `@storelens/ui`, which depends on recharts (`apps/web/src/components/landing/analytics-preview.tsx:9`). Bundle size was not measured. **Partial**.
- **Admin billing overview:** loads every subscription to compute monthly revenue in memory (`apps/web/src/lib/admin-billing.ts:56-68`). An aggregate query is **Planned**.
- **Usage counts:** `usageSince` loads one user's audits for one period and counts them in memory (`apps/web/src/lib/billing.ts:147-156`). Acceptable at the current scale.
- **Size and duplication:** `apps/web/src/components/admin/forms.tsx` has 759 lines. Dates are formatted inline in many pages; `apps/web/src/lib/dates.ts` only does date arithmetic. Consolidation is **Planned**.

## 11. Testing

CI run `48673245029` on `fbf01e1` (§15):

- **"Lint, typecheck, test":** 825 tests passed in 7 packages: web 220, checks 208, shared 142, worker 134, analytics 85, db 27 and platform 9. On `517df0e` the total was 720; the new tests are in web (#59, #60, #63) and shared (#63).
- **End-to-end:** 23 passed and 19 skipped, each skipped by its own condition (for example, the email-gate test needs a local mail catcher).
  - The suite runs in a mobile and a desktop browser project (`apps/web/playwright.config.ts`). It covers the anonymous audit flow from URL to report, cached audits with the share and print pages, the anonymous rate limit, the image optimiser's host rule, the sign-in requirement for store scans, and the responsive layout (`apps/web/e2e/`).

| Gap                   | Finding on `main`                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| API route tests       | 47 route handlers. Unit tests call two of them, with the database mocked: `GET /api/health` (`apps/web/test/health.test.ts`) and `PUT /api/account/profile` (`apps/web/test/profile-store-url.test.ts`, #63). The end-to-end suite calls six (`/api/audits`, `/api/audits/[id]`, `/api/audits/[id]/pdf`, `/api/e2e/share-token/[id]`, `/api/scans`, `/api/scans/[id]/csv`). No admin, auth, billing, Shopify or Stripe route has a route-level test. | **Partial** |
| Billing               | Billing rules are tested as pure functions only (`packages/shared/test/billing.test.ts`), not checkout, the webhook, plan requests or refunds.                                                                                                                                                                                                                                                                                                       | **Partial** |
| Email gate end-to-end | The email-gate test (confirmation email, full report, PDF) runs only with a local mail catcher, so it is skipped in CI (`apps/web/e2e/email-gate.spec.ts:14`).                                                                                                                                                                                                                                                                                       | **Partial** |
| Security tests        | Tests cover the worker's SSRF guard (`apps/worker/test/unit/ssrf.test.ts`), the image optimiser rule (`apps/web/e2e/image-proxy.spec.ts`), row-level security (`packages/db/test/rls.test.ts`), audit rate limits (`packages/shared/test/rate-limit.test.ts`), Sentry redaction (`apps/web/test/sentry-privacy.test.ts`) and session cookies (`apps/web/test/session-cookies.test.ts`). Further security work is tracked privately (`SECURITY.md`).  | **Partial** |

## 12. Work in review (not on `main`)

All **Planned** until merged. Open pull requests on 11 December:

- **#55, queue recovery (ADR-016):** Postgres becomes the record of audits that still need a worker. A reconciler re-creates lost jobs, heartbeats and run fencing stop a stale worker from writing, and an audit can wait up to 24 hours instead of 10 minutes. It includes an additive migration.
- **#61, audit-browser proxy:** when one request or response fails, only that connection closes and the worker run continues.
- **#62, check accuracy:** fixes two false results on Shopify's Dawn theme by detecting the real Add to cart button and Dawn's cart totals note.
- **#52, CI (written while the repository was private):** skips CI for pull requests that change only docs, drops the second run after a merge, and adds a manual trigger, with matching changes to the secret-scan workflow and the docs.

Merged since the previous revision: #63 (staff profile without a store URL), #59 (account menu without the email) and #60 (check-count copy on the landing page and in the FAQ). They are on `main` but not live, like #58 (signed-in layout on phones and tablets), which the previous revision already covered (see Production).

## 13. Roadmap: StoreLens Master SRS phases

The approved StoreLens Master SRS is not in this repository. On 11 December, the Markdown files on every branch were searched for it again. This section therefore uses the SRS phase names only and does not restate the scope of any phase.

- Everything in Phases 1 to 6 is **Planned**.
- "Groundwork on `main`" lists existing code that may relate to a phase. That link is our reading of the phase name, not the SRS text.

### Phase 0 — Trustworthy CRO Intelligence Foundation

**What exists on `main`:**

- **Implemented:**
  - evidence-backed findings, "not verifiable" instead of guesses, and observed vs inferred labels;
  - 61 registered checks and coverage-gated scoring (§4, §5);
  - the on-demand worker with dispatch alerts, Sentry and `/api/health`;
  - the security controls in §8, including the ruleset on `main`;
  - US-dollar display.
- **Partial:** queue reliability, timeout handling, copy accuracy, route tests, desktop speed data and SEO depth.

**Gaps found in this assessment (Planned unless marked):**

1. **Reliability:**
   - queue recovery from Postgres (in review, #55);
   - save partial results when the job limit fires.
2. **Accuracy depth:**
   - use the desktop PageSpeed data;
   - SEO indexability (robots.txt, sitemap) as stored findings;
   - navigation depth, search quality and broken links;
   - information hierarchy and media quality.
3. **Truthful copy (§9):**
   - deploy the landing page and FAQ check-count copy (on `main` since #60);
   - the services list, the FAQ payments and admin-access answers, and the README;
   - `historyDays` everywhere, and "Issues to fix" that leaves out issues marked done;
   - update ADR-008.
4. **Tests:**
   - route tests on real Postgres for billing, the Stripe webhook, admin, account, auth and Shopify routes;
   - the email-gate test in CI.
5. **Owner configuration:**
   - a PageSpeed key for the worker (not set in the worker runs of 9 and 10 December);
   - other production keys (AI, Stripe, Turnstile, Resend) and the legal details: **Unverified**;
   - deploy `main` to production when the owner approves: the web app still runs `22bcc1f`;
   - update `AGENTS.md` and `docs/DEPLOY.md` now that the ruleset is on.
6. **Security work** is tracked privately (`SECURITY.md`).

### Phases 1 to 6

| Phase                                     | Status      | Groundwork on `main` (inferred link)                                                                                                                                            |
| ----------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 — CRO Action Intelligence         | **Planned** | Prioritised findings (impact × confidence ÷ effort), quick wins, templated fix guides, a merchant checklist, the growth plan, revenue estimates from the merchant's own metrics |
| Phase 2 — eCommerce Business Intelligence | **Planned** | Shopify order sync and store snapshot (#33); `/app` analytics and demographics screens on demo data, behind flags                                                               |
| Phase 3 — Marketing Intelligence          | **Planned** | The tracking audit (30 tools); market playbooks and per-country report sections                                                                                                 |
| Phase 4 — Predictive Intelligence         | **Planned** | None found. Revenue figures are estimates from published ranges, not predictions                                                                                                |
| Phase 5 — Executive Decision Intelligence | **Planned** | The AI brief for one audit (`/api/ai/brief`)                                                                                                                                    |
| Phase 6 — Platform Expansion              | **Planned** | Platform detection, limited audits of other platforms, WooCommerce and generic fix-guide wording (`packages/platform`)                                                          |

### Backlog not yet placed in an SRS phase

All **Planned**. The owner decides where each item belongs.

- Audit-to-audit comparison; scheduled audits (the model exists) with score-drop alerts; a competitor audit comparison building on store scans.
- Billing additions on top of the existing plans and entitlements (§2): a bonus-audit ledger, grace periods, and failed-payment notices. Failed invoices are already recorded as failed payments (`apps/web/src/lib/stripe.ts`), but no notice is sent.
- An affiliate programme: commissions only from confirmed payments, reversed on refund, with payouts approved by hand.
- An admin console: a per-job queue view, database feature flags, a maintenance mode, and a log of admin actions.
- Performance and consolidation: a static home page, no charts on the landing page, aggregate admin queries, shared date formatting, smaller admin forms, and the unused models used or removed.

## 14. Operational notes

- Production runs `22bcc1f` in the web app. A production deploy of `main` applies pending migrations first; no migration was added to `main` after `22bcc1f` (`git diff --name-only 22bcc1f origin/main -- packages/db` is empty).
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

# Tracking tools (30) and groups (5): PIXELS in packages/shared/src/pixels.ts
# Prisma models (26) and migrations (20)
grep -c '^model ' packages/db/prisma/schema.prisma
ls packages/db/prisma/migrations | grep -c '^20'

# API route handlers (47)
find apps/web/src/app/api -name route.ts | wc -l

# Test counts
gh run view 48673245029 --log | grep -E 'RUN |Tests |passed|skipped'

# Worker configuration seen in the scheduled runs of 9 and 10 December
for r in 48366115488 48628747584; do
  gh run view "$r" --log | grep -E '##\[warning\]|LLM_PROVIDER: |RETENTION_MODE: |Browser starts' | sort -u
done

# Ruleset on main and repository security settings
gh api repos/Haris-DS/storelens/rulesets
gh api repos/Haris-DS/storelens --jq '{allow_auto_merge, security_and_analysis}'
```

## 16. Limitations

- Production was inspected only through GitHub: the public logs of two scheduled worker runs, the ruleset and the repository settings. Vercel, Supabase, Stripe, Upstash and Cloudflare were not inspected, and the production commit (`22bcc1f`) comes from the owner's deployment record. Everything marked Unverified needs a check there.
- Statuses come from reading the code and one CI run. Features were not exercised by hand.
- "No reads or writes found" means none were found by searching the code.
- The SRS was not available, so the roadmap uses phase names only.
