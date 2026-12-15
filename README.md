# StoreLens

Evidence-based CRO and AOV audits for Shopify stores. A merchant enters a store URL; StoreLens crawls it on mobile and desktop, runs 60+ deterministic and AI-assisted checks ([catalog](docs/checks-catalog.md)), and returns a prioritized report with proof (selectors, screenshot crops, metrics). Customers see what is wrong, why and where; the step-by-step Shopify fix guides are for the StoreLens team.

## Status

Phase 1 (URL audit + report) — implementation complete and deployed on the free-tier topology: web on Vercel, the audit worker on GitHub Actions (ADR-013, ADR-014); awaiting the acceptance run on real stores. Phase 2 is planned, not started. See:

- [`docs/PRD.md`](docs/PRD.md) — product requirements (source of truth)
- [`docs/plans/phase-1.md`](docs/plans/phase-1.md) — Phase 1 implementation plan
- [`docs/plans/phase-2.md`](docs/plans/phase-2.md) — Phase 2 roadmap (revenue estimator shipped; remaining items folded into the Growth Suite plan)
- [`docs/plans/growth-suite.md`](docs/plans/growth-suite.md) — Growth Suite: discovery, gap analysis and phased proposal (data connections, analytics & demographics dashboards, 70+ checks, recommendations engine, A/B analyzer, mobile audit, report UX). Phase 1 (platform adapter, demo data, `/app` workspace with Analytics and Demographics, behind `FEATURE_*` flags) is implemented; try it locally at `/app/demo` (the flags are off in production).
- [`docs/adr/`](docs/adr/README.md) — architecture decisions
- [`docs/checks-catalog.md`](docs/checks-catalog.md) — generated catalog of all checks and fix guides
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — deployment and rollback guide (Vercel + GitHub Actions + Supabase + Upstash)

## Repository layout

```
apps/web        Next.js 16 app: landing, audit progress, report, dashboard, admin   (Vercel)
apps/worker     Crawl + analysis pipeline: Playwright + BullMQ consumers            (GitHub Actions, on demand)
packages/db     Prisma 7 schema, migrations, client
packages/checks CRO check library (60+ checks), in-browser DOM extractor, fixture store
packages/shared zod schemas, types, constants, scoring, fix-guide templating
packages/ui     Shared React components (score ring, category bars, finding cards, dashboard charts)
packages/analytics  Analytics/demographics snapshot types, metric math, insight lines, demo-data provider
packages/platform   PlatformAdapter: Shopify / WooCommerce / generic fix steps and admin links
scripts         seed, run-audit CLI, acceptance runner
docs            PRD, plan, ADRs, check catalog, deploy guide
```

## Prerequisites

- Node.js 22+ (`.nvmrc`)
- pnpm 10 (`npm i -g pnpm@10`; corepack is not bundled with Node 25+)
- Docker (OrbStack or Docker Desktop) for local Postgres + Redis
- Chromium for Playwright: `pnpm --filter @storelens/checks exec playwright install chromium`

## Getting started

```bash
pnpm install
cp .env.example .env          # fill in values; see comments per variable
docker compose up -d          # Postgres :5432, Redis :6379
pnpm --filter @storelens/db db:deploy
pnpm dev                      # web on :3000, worker with health on :8080
```

No Docker? `pnpm dev:services` starts an embedded PostgreSQL 16 and a Redis 7 (compiled once with the system clang; ~1 min on first run) on the same ports, plus a static server on `:4011` for `STORAGE_DRIVER=local` screenshots. Data persists under `.dev-services/`. Set `STORAGE_DRIVER=local`, `STORAGE_LOCAL_DIR=<absolute path>/.storage` and `STORAGE_PUBLIC_URL=http://127.0.0.1:4011` in `.env`. Development only.

The web app, worker, Prisma and scripts all read the single root `.env` (Next.js is pointed at it from `next.config.ts`).

Common tasks:

```bash
pnpm lint          # ESLint across workspaces
pnpm typecheck     # tsc --noEmit across workspaces
pnpm test          # Vitest across workspaces (unit + browser integration, no network)
pnpm format        # Prettier write
```

Database (Prisma 7, `packages/db`):

```bash
pnpm --filter @storelens/db db:generate   # generate the client into packages/db/generated (also runs on build)
pnpm --filter @storelens/db db:migrate    # create/apply a migration locally (needs DIRECT_URL)
pnpm --filter @storelens/db db:deploy     # apply pending migrations (CI/production)
pnpm --filter @storelens/db db:studio     # browse data
```

Migrations are plain SQL in `packages/db/prisma/migrations`. Prisma config lives in `packages/db/prisma.config.ts` and reads the root `.env`.

Web app (`apps/web`, Next.js 16 App Router):

```bash
pnpm --filter @storelens/web dev          # http://localhost:3000
pnpm --filter @storelens/web build        # production build (needs DATABASE_URL + AUTH_SECRET set)
pnpm --filter @storelens/web e2e          # Playwright E2E against a running stack — see apps/web/e2e/README.md
```

Without `TURNSTILE_SECRET_KEY` the captcha is bypassed in development only; production refuses anonymous audits without it. Cloudflare's test keys (`1x…AA`, `2x…AB`, `3x…FF`) are accepted so the public audit keeps working, but they provide no bot protection and show a “for testing only” banner — the server logs a warning and caps anonymous audits at 20 an hour across all visitors. Create a Managed widget for your domain at Cloudflare → Turnstile and set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`. Without Supabase variables the app runs in anonymous mode (teaser reports, no sign-in).

Audit rate limits (`packages/shared/src/rate-limit.ts`, counted in Postgres — ADR-005): 6 audit requests per IP per 10 minutes for everyone, at most 3 audits waiting or running per account or anonymous IP, 3 audits per day per anonymous IP, 25 per day per signed-in account (admins exempt from all but the first); while production runs on Turnstile test keys, 20 anonymous audits an hour from all networks together. Limited responses are `429` with a `Retry-After` header.

Worker (`apps/worker`):

```bash
pnpm --filter @storelens/worker dev        # BullMQ consumers + Playwright, health on :8080/healthz
pnpm --filter @storelens/worker test       # unit + browser integration tests (fixture store, no network)
TEST_DATABASE_URL=postgresql://... pnpm --filter @storelens/worker test   # also runs the Postgres-backed repository tests
TEST_DATABASE_URL=postgresql://... TEST_REDIS_URL=redis://... pnpm --filter @storelens/worker test   # plus the queue recovery tests (throwaway Redis only)
docker build -f apps/worker/Dockerfile -t storelens-worker .              # container image (Playwright base) for container hosts; production runs on GitHub Actions without it
```

The worker never needs an LLM key for tests: `LLM_PROVIDER=mock` makes AI checks `not_detectable` instead of guessing.

Every request to the audited store is made by the audit browser, not a plain HTTP client — Shopify's edge returns 429 to non-browser clients (ADR-012).

Scripts (`scripts/`):

```bash
pnpm --filter @storelens/scripts seed                     # sync check definitions (no fake data)
pnpm --filter @storelens/scripts run-audit https://store.com --wait
pnpm --filter @storelens/scripts acceptance stores.txt    # Phase 1 acceptance: ≥ 90% success, < 180 s each
pnpm --filter @storelens/checks catalog                   # regenerate docs/checks-catalog.md
```

## Accounts, plans, payments and the administrator

- **Sign-up** collects first and last name, email, phone, store URL and a password. Supabase Auth
  hashes the password and emails a confirmation link; the account (profile + trial) is created
  when the link is opened. For a branded, cross-device confirmation email paste
  [`docs/supabase/confirm-signup.html`](docs/supabase/confirm-signup.html) into Supabase →
  Authentication → Emails → _Confirm signup_, and make sure _Confirm email_ is enabled. Audits
  run anonymously in a browser are claimed when the account signs in there (opening the link
  signs it in), and their reports then show every finding whatever the plan (decision D5).
- **Customer workspace**: `/dashboard` (KPIs, score history, audits), `/account` (profile),
  `/account/billing` (plan, Stripe billing portal, payment history), `/account/password`.
- **Plans** (Basic / Premium / Ultra): prices, limits, features and card copy are edited in
  **Admin → Plans & pricing**. Empty prices show "Pricing coming soon".
- **Payments (Stripe)**: set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, add the webhook
  endpoint `/api/stripe/webhook` with the events listed in `.env.example`, then save each plan
  (or press _Sync prices to Stripe_) to publish its prices. Subscriptions are activated only by
  Stripe webhooks — nothing is simulated. **Admin → Payments** shows collected revenue, failed
  payments and refunds (with a refund action). Without Stripe, customers request a plan and an
  admin approves it in **Admin → Plan requests**.
- Create the administrator once per environment. Pass the credentials from your secret manager or
  shell — never commit them:

```bash
ADMIN_BOOTSTRAP_EMAIL=… ADMIN_INITIAL_PASSWORD=… pnpm --filter @storelens/scripts create-admin
```

Add `--reset-password` to overwrite an existing password. Also put the email in `ADMIN_EMAILS` for
the web deployment. Supabase Auth hashes the password; StoreLens never stores it.

## CRO intelligence and AI

- **Target market**: the audit form asks where the store sells (USA, Europe, Middle East, Asia…).
  Payment, delivery, trust and pricing advice follows that market's playbook.
- **Fixes**: customers see what is wrong, why, where, the evidence and the impact — not the
  implementation steps. Each issue offers "Get this fixed for you", which sends a lead to the
  StoreLens CRO developer. Staff still see full fix steps.
- **AI** (Vercel AI SDK; Gemini free tier by default, Groq as fallback, Claude optional):
  - _CRO analyst brief_ on every report (cached per audit).
  - _Report assistant_ that answers questions from the report only.
  - _Website assistant_ that explains StoreLens and recommends a plan from live prices. When a
    visitor wants help it shows a contact form inside the chat; the form posts to `/api/leads`
    (source `ai-chat`), so the AI never sees contact details.
  - Free tiers may keep and review prompts, and Google's terms for the Gemini free tier ask for
    no personal information. So email addresses and phone numbers typed into either assistant
    are replaced with placeholders before the model is called and restored in the answer
    (`lib/ai/contact-redaction.ts`), and no assistant receives Shopify sales data.
  - Daily budget across all visitors (`lib/ai/budget.ts`, counted in the `AiUsage` table):
    website assistant 200 requests, report assistant 400, new briefs 150 per UTC day.

## Roles

- **Super admin** (platform owner): everything — subscribers, payments and refunds, plans and
  pricing, settings, subscribers' connected-store performance, and appointing staff admins.
  Set by `SUPER_ADMIN_EMAILS` (or `ADMIN_EMAILS` when that is unset) and by
  `scripts/create-admin.ts`. Roles from these variables go only to confirmed email addresses
  and only ever promote, never demote.
- **Admin** (staff): users, audits, plan requests, leads and checks. Appointed by a super admin on
  the user's admin page.
- **User** (customer): their own audits, reports, store performance and billing.

## Shopify store connection

Customers connect their store on **Account → Store performance** and see 30-day revenue, orders,
AOV, daily revenue, top products and the live theme. With `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET`
set they use Shopify OAuth (read-only); without them (as in production today) they connect their
own app's client credentials or an Admin API access token from an older custom app.

Each store also has a **control centre** (`/account/shopify/<id>`): settings health for the target
market (shipping zones, tax-inclusive pricing, currencies, digital wallets), tracking pixels
(GA4, Meta, TikTok, Clarity — installed through one ScriptTag; checkout purchase events still need
the official apps or a custom pixel), and quick links into Shopify admin.

1. In the [Shopify Partner dashboard](https://partners.shopify.com) create an app (custom
   distribution for your own clients, or public for the App Store).
2. App URL: `<APP_URL>/account/shopify`; allowed redirection URL:
   `<APP_URL>/api/shopify/callback`.
3. Compliance webhooks (customer data request, customer redact, shop redact):
   `<APP_URL>/api/shopify/webhooks`. `app/uninstalled` is registered automatically on install.
4. Copy the Client ID and Client secret into `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET`.
5. Reading orders requires _Protected customer data_ access (level 1) in the Partner dashboard for
   public apps. StoreLens stores only aggregated totals and product titles — no customer PII.

Access tokens and client credentials are encrypted at rest (AES-256-GCM, key `SHOPIFY_TOKEN_KEY`,
else `AUTH_SECRET`); disconnecting uninstalls the app from the store.

## Security

- **Headers**: Content-Security-Policy (self + Turnstile, Supabase, Sentry; no framing or
  plugins), HSTS (2 years, preload), COOP, nosniff, strict referrer and permissions policies.
- **Auth**: Supabase hashes passwords; sign-in, sign-up, reset and magic-link requests are
  limited per IP and per email. Roles are enforced server-side on every admin page and API;
  suspended accounts lose staff access. Only super admins change billing, pricing or roles.
  Staff roles from `ADMIN_EMAILS` / `SUPER_ADMIN_EMAILS` need a confirmed email address.
- **CSRF**: SameSite=Lax session cookies plus a same-origin check on every API write.
- **SSRF**: user-supplied URLs (theme detector, audits) are resolved and checked against
  private/reserved ranges on every redirect hop. The audit browser sends all of its traffic
  through a local proxy that applies the same check to every request, redirect, frame, image and
  in-page fetch, and connects only to the addresses it checked (no DNS rebinding). The image
  optimizer (`/_next/image`) serves our own images only.
- **Payments**: Stripe webhooks are signature-verified, claimed once per event and re-read
  from Stripe before applying. **Shopify**: OAuth HMAC + state cookie, encrypted tokens,
  verified webhooks, validated pixel ids.
- **AI**: inputs are size-capped, limited per IP and by a daily budget; contact details are
  replaced before they reach the model; assistants never receive fix steps or sales data, and
  website text is treated as data.
- **Bot protection**: set real Cloudflare Turnstile keys in production (test keys always pass,
  so production then caps anonymous audits at 20 an hour).
- **Worker**: the audit browser runs inside Chromium's sandbox (the workflow falls back to
  `BROWSER_SANDBOX=false`, with a warning, only when the runner cannot provide one); secrets
  reach only the steps that need them; GitHub Actions are pinned to commit SHAs and updated by
  a weekly Dependabot pull request.
- **Retention**: the worker's daily clean-up deletes anonymous audits 30 days after they run and
  sign-in activity after 180 days once the repository variable `RETENTION_MODE=delete` is set
  (the default, `report`, only counts what is due). See [`docs/DEPLOY.md`](docs/DEPLOY.md#retention-and-data).
- **Monitoring**: `/api/health` for uptime monitors (details for signed-in staff only); Sentry
  when its DSNs are set, with headers, cookies, bodies, query strings and user details removed.
- **Repository**: the repository is public. GitHub secret scanning and push protection are on,
  and every pull request and push to `main` runs gitleaks with our own rules as well
  (`.gitleaks.toml`, `.github/workflows/secret-scan.yml`). Agents follow [`AGENTS.md`](AGENTS.md),
  and a local `pre-push` hook refuses pushes to `main`. See
  [`docs/DEPLOY.md`](docs/DEPLOY.md#repository-safeguards).

## Deploying

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for setup, deploys and rollback. In short: the Vercel
project is not connected to Git, so production is deployed with `vercel deploy --prod` from an
up-to-date `main`; the audit worker runs on GitHub Actions from `main` whenever the web app queues
a job (ADR-014). After a deploy, `/api/health` should answer 200 `{"status":"ok"}`.

Production deploys on Vercel run `scripts/vercel-migrate.mjs` before the build: it applies any
pending Prisma migrations to the production database (`DIRECT_URL`, else `DATABASE_URL`) and
fails the deploy if a migration fails. Preview deploys never migrate. Set `SKIP_DB_MIGRATE=1` to
skip it in an emergency.

## Services and environment variables

Every variable is documented inline in [`.env.example`](.env.example), including which app reads it.

| Service                                       | Used for                                                                                       | Variables                                                                                                                                                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Postgres (Supabase / docker-compose)          | primary database                                                                               | `DATABASE_URL`, `DIRECT_URL`, `DATABASE_POOL_MAX`, `DATABASE_IDLE_MS`, `SKIP_DB_MIGRATE`                                                                                                                                                              |
| Redis (Upstash / docker-compose)              | BullMQ job queue                                                                               | `REDIS_URL`                                                                                                                                                                                                                                           |
| On-demand worker (GitHub Actions)             | the web app starts the Worker workflow; the worker exits when idle                             | `WORKER_DISPATCH_REPO`, `WORKER_DISPATCH_TOKEN`, `WORKER_EXIT_WHEN_IDLE_MS`, `WORKER_MAX_RUNTIME_MS`, `LOG_FORMAT`, `LOG_REDACT`, `WORKER_WAKE_URL` (sleep-on-idle hosts)                                                                             |
| AI checks and personalization (worker)        | Gemini free tier by default (`LLM_PROVIDER=free`: Gemini → OpenRouter → Groq); Claude optional | `LLM_PROVIDER`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_MODEL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_VISION`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_FAST_MODEL`, `LLM_MAX_COST_CENTS_PER_AUDIT` |
| AI assistants (web)                           | brief, report assistant, website assistant                                                     | `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY`, `AI_PROVIDER`, `AI_MODEL`, `AI_ALLOW_PRIVATE_DATA`                                                                                                                               |
| Google PageSpeed Insights                     | Lighthouse + CrUX performance data                                                             | `PAGESPEED_API_KEY`                                                                                                                                                                                                                                   |
| S3-compatible storage (Supabase Storage / R2) | screenshots, evidence crops, PDFs                                                              | `STORAGE_DRIVER`, `STORAGE_BUCKET_URL`, `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_URL`, `STORAGE_LOCAL_DIR`                                                                                     |
| Supabase Auth                                 | email/password, magic link, password reset                                                     | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_SECRET`, `ADMIN_EMAILS`                                                                                                                               |
| Stripe                                        | card payments, subscriptions, refunds                                                          | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`                                                                                                                                                                                                          |
| Resend                                        | report-ready and lead emails                                                                   | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`                                                                                                                                                                                                  |
| Cloudflare Turnstile                          | bot protection on the audit form                                                               | `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`                                                                                                                                                                                              |
| Sentry                                        | error monitoring (off until a DSN is set)                                                      | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`                                                                                                                                                           |
| Legal pages                                   | company details on /privacy and /terms                                                         | `NEXT_PUBLIC_LEGAL_COMPANY_NAME`, `NEXT_PUBLIC_LEGAL_COMPANY_ADDRESS`, `NEXT_PUBLIC_LEGAL_CONTACT_EMAIL`, `NEXT_PUBLIC_LEGAL_JURISDICTION`                                                                                                            |
| Developer profile                             | the CRO developer named in reports                                                             | `DEVELOPER_NAME`, `DEVELOPER_TITLE`, `DEVELOPER_BOOKING_URL`, `DEVELOPER_PHOTO_URL`                                                                                                                                                                   |
| Crawler identity                              | user agent + disclosure page                                                                   | `CRAWLER_USER_AGENT`, `WORKER_CONCURRENCY`, `PORT`                                                                                                                                                                                                    |
| Growth Suite feature flags                    | /app workspace, analytics and demographics dashboards                                          | `FEATURE_APP_SHELL`, `FEATURE_ANALYTICS`, `FEATURE_DEMOGRAPHICS` (unset = on in dev, off in production)                                                                                                                                               |
| Test-only                                     | E2E against a local fixture store — never in production                                        | `ALLOW_PRIVATE_TARGETS`, `E2E_DNS_OVERRIDE`, `E2E_HELPERS`                                                                                                                                                                                            |

## Conventions

- TypeScript strict mode everywhere; every external input (HTTP body, LLM output, crawler output, Shopify JSON) is validated with zod.
- Conventional commits; one feature per branch; every change reaches `main` through a pull request with green checks, approved by the owner or under the owner's auto-merge policy for low-risk changes. The rules for agents and people are in [`AGENTS.md`](AGENTS.md). GitHub enforces the merge gate on `main` with a ruleset; see [`docs/DEPLOY.md`](docs/DEPLOY.md#repository-safeguards).
- No fake data in product code. Seed data lives only in `scripts/seed` and tests; the seed only syncs check definitions.
- Checks are pure functions over serialized page captures (ADR-007); adding a check is one file plus fixtures, registered in `packages/checks/src/registry.ts`.
- CI (`.github/workflows/ci.yml`) runs format check, lint, typecheck, unit/integration tests (with Postgres), catalog drift check, and the E2E suite.
