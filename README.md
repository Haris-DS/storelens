# StoreLens

Evidence-based CRO and AOV audits for Shopify stores. A merchant enters a store URL; StoreLens crawls it, runs a catalog of deterministic and LLM-assisted checks, and returns a prioritized report with proof and step-by-step Shopify fix guides.

## Status

Phase 1 (URL audit + report) — in progress. See:

- [`docs/PRD.md`](docs/PRD.md) — product requirements (source of truth)
- [`docs/plans/phase-1.md`](docs/plans/phase-1.md) — Phase 1 implementation plan (approved)

## Repository layout

```
apps/web        Next.js app: landing, audit progress, report, dashboard, admin   (Vercel)
apps/worker     Crawl + analysis pipeline: Playwright + BullMQ consumers         (Railway)
packages/db     Prisma schema, migrations, client
packages/checks CRO check library (deterministic rules + LLM check definitions)
packages/shared zod schemas, types, constants, scoring
packages/ui     Shared React components (score ring, category bars, finding cards)
scripts         seed and one-off scripts
docs            PRD, plans, ADRs, check catalog
```

## Prerequisites

- Node.js 22+ (`.nvmrc`)
- pnpm 10 (`npm i -g pnpm@10`; corepack is not bundled with Node 25+)
- Docker (OrbStack or Docker Desktop) for local Postgres + Redis
- Chromium for Playwright (check fixtures and the worker): `pnpm --filter @storelens/checks exec playwright install chromium`

## Getting started

```bash
pnpm install
cp .env.example .env          # fill in values; see comments per variable
docker compose up -d          # Postgres :5432, Redis :6379
pnpm dev                      # runs every workspace's dev task via Turborepo
```

Common tasks:

```bash
pnpm lint          # ESLint across workspaces
pnpm typecheck     # tsc --noEmit across workspaces
pnpm test          # Vitest across workspaces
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
```

Without `TURNSTILE_SECRET_KEY` the captcha is bypassed in development only; production refuses to start audits without it.

Worker (`apps/worker`):

```bash
pnpm --filter @storelens/worker dev        # BullMQ consumers + Playwright, health on :8080/healthz
pnpm --filter @storelens/worker test       # unit + browser integration tests (fixture store, no network)
TEST_DATABASE_URL=postgresql://... pnpm --filter @storelens/worker test   # also runs the Postgres-backed repository tests
docker build -f apps/worker/Dockerfile -t storelens-worker .              # production image (Playwright base)
```

The worker never needs an LLM key for tests: `LLM_PROVIDER=mock` makes AI checks `not_detectable` instead of guessing.

## Services and environment variables

Every variable is documented inline in [`.env.example`](.env.example), including which app reads it.

| Service                                       | Used for                               | Variables                                                                                                               |
| --------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Postgres (Supabase / docker-compose)          | primary database                       | `DATABASE_URL`, `DIRECT_URL`                                                                                            |
| Redis (Railway / docker-compose)              | BullMQ job queue                       | `REDIS_URL`                                                                                                             |
| Anthropic Claude                              | LLM checks + fix-guide personalization | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_FAST_MODEL`, `LLM_PROVIDER`, `LLM_MAX_COST_CENTS_PER_AUDIT`          |
| Google PageSpeed Insights                     | Lighthouse + CrUX performance data     | `PAGESPEED_API_KEY`                                                                                                     |
| S3-compatible storage (Supabase Storage / R2) | screenshots, evidence crops, PDFs      | `STORAGE_*`                                                                                                             |
| Supabase Auth                                 | magic link + Google sign-in            | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_SECRET`, `ADMIN_EMAILS` |
| Resend                                        | report-ready and lead emails           | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`                                                                    |
| Cloudflare Turnstile                          | bot protection on the audit form       | `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`                                                                |
| Sentry                                        | error monitoring                       | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`                                                                                  |

## Conventions

- TypeScript strict mode everywhere; every external input is validated with zod.
- Conventional commits; one feature per commit; feature branches merged into `main` with `--no-ff`.
- No fake data in product code. Seed data lives only in `scripts/seed` and tests.
- CI (`.github/workflows/ci.yml`) runs format check, lint, typecheck and tests on every PR.
