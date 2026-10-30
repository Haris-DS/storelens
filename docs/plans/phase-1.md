# Phase 1 Implementation Plan — URL audit + report

Status: **approved 2026-10-30; implementation steps 1–20 complete.** Remaining before Phase 1 sign-off: configure services (`docs/DEPLOY.md`), run the E2E suite against a real stack, and run `scripts/acceptance.ts` on 10 real Shopify stores.

Deviations from the plan as written: the in-browser extractor lives in `packages/checks/src/extractor` (shared by the fixture harness and worker — ADR-007 updated); `Subscription` and payments are deferred to Phase 2 as noted; the fixture store used by worker integration tests and E2E lives in `packages/checks/src/testing`; all store-facing HTTP (platform detection, discovery, robots.txt) goes through the audit browser rather than undici after the first real-store run showed Shopify returns 429 to non-browser clients (ADR-012).

First real run (2026-10-30, `theme-dawn-demo.myshopify.com`, mock LLM, no PSI key): done in 38 s, 10 page views, 41 findings (12 fail / 6 warning / 19 pass / 4 not detectable), overall score 66.

Scope is exactly PRD §6 "Phase 1". Payments (Paddle/Lemon Squeezy) are not in the Phase 1 scope list, so no billing code is built in this phase; the `Subscription` table is deferred to Phase 2 with it.

---

## 1. Decisions that need your sign-off (will become ADRs in `docs/adr/`)

| #       | Decision                  | Choice                                                                                                                                                                                                                                                                                                                                | Why                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADR-001 | Auth                      | **Supabase Auth** (over Clerk)                                                                                                                                                                                                                                                                                                        | `signInWithOtp` sends a magic link and creates the user implicitly — exactly the report email-gate flow. Google OAuth built in. One vendor with Postgres + Storage (one dashboard/bill, no user-sync webhooks). Server-side session verification via `@supabase/ssr`. Free tier 50k MAU vs Clerk 10k. Supabase's default SMTP is limited to ~2 emails/hour, so Resend is wired in as Supabase custom SMTP. |
| ADR-002 | DB + storage              | **Supabase Postgres** (Prisma 7 + `@prisma/adapter-pg`) and **Supabase Storage via its S3-compatible API**                                                                                                                                                                                                                            | Keeps PRD env names (`STORAGE_BUCKET_URL/ACCESS_KEY/SECRET_KEY`) and makes Cloudflare R2 a drop-in swap later. Screenshots are of public store pages → public-read bucket with unguessable object keys (`audits/<auditId>/<random>.webp`), deleted by the retention job.                                                                                                                                   |
| ADR-003 | Queue + worker hosting    | **Railway**: worker (Dockerfile on the official Playwright image) + Railway Redis on the private network                                                                                                                                                                                                                              | BullMQ needs persistent TCP Redis with blocking commands; Upstash bills per command, which makes BullMQ polling cost unpredictable. The Vercel web app connects to Railway Redis (TLS public proxy) only to enqueue jobs.                                                                                                                                                                                  |
| ADR-004 | Live progress             | **Polling** every 2s of `GET /api/audits/:id`                                                                                                                                                                                                                                                                                         | Worker writes step state to Postgres anyway; polling is robust on Vercel serverless, SSE adds connection-lifetime issues for no UX gain at 2s.                                                                                                                                                                                                                                                             |
| ADR-005 | Rate limiting             | **Postgres** count of audits by `ipHash` (SHA-256 of IP + `AUTH_SECRET`) in the last 24h                                                                                                                                                                                                                                              | No Redis on the web hot path; Turnstile verified server-side first.                                                                                                                                                                                                                                                                                                                                        |
| ADR-006 | LLM personalization scope | Fix **steps are rendered from templates deterministically** (`{{productName}}`, `{{themeName}}`, `{{collectionName}}`, `{{currency}}`). The LLM only writes `personalizedTitle` + a 1–2 sentence "why this matters for your store", in **one batched call per audit** on the fast model.                                              | Strictest reading of "must not invent new steps"; keeps cost well under budget.                                                                                                                                                                                                                                                                                                                            |
| ADR-007 | Check execution model     | Checks are **pure functions over a serialized `PageCapture`** (HTML + extracted element geometry + metrics), produced by one in-browser extractor script                                                                                                                                                                              | Unit-testable with fixtures, integration test runs from saved snapshots with no network, and checks never touch Playwright.                                                                                                                                                                                                                                                                                |
| ADR-008 | Models                    | `ANTHROPIC_MODEL=claude-sonnet-5-5` (vision checks), `ANTHROPIC_FAST_MODEL=claude-haiku-5-5` (personalization)                                                                                                                                                                                                                        | Verified today on docs.claude.com: both are current IDs. Sonnet 5.5 $2/$10 per MTok, Haiku 5.5 from $0.10/$0.50. Estimated LLM spend/audit ≈ $0.04–0.07 (see §7).                                                                                                                                                                                                                                          |
| ADR-009 | Toolchain pins            | Node ≥ 22 (engines; deploy on 22 LTS), pnpm 10, TypeScript 6.0 (last JS-based line; TS 7 native is too new for the plugin ecosystem), Prisma 7.10 (CLI 8 is still RC), Next 16, React 19, Tailwind 4, zod 4, BullMQ 6, Playwright 1.64, Vitest 5                                                                                      | Stable, current, mutually compatible.                                                                                                                                                                                                                                                                                                                                                                      |
| ADR-010 | robots.txt                | Honor `robots.txt` for all discovery/navigation **except** the single `/cart` page view and `/cart.js` (Shopify's default robots.txt disallows `/cart` for all agents, which would make the cart checks impossible). Never touch `/checkout`. Clear UA: `StoreLensBot/1.0 (+<APP_URL>/bot)` with a `/bot` page explaining what we do. | "Where reasonable" needs a line drawn; this is the proposed line.                                                                                                                                                                                                                                                                                                                                          |
| ADR-011 | Local git workflow        | Feature branch per item in §9, merged to `main` with `--no-ff` (so each "PR" is visible in history), conventional commits                                                                                                                                                                                                             | You chose local-only for now; switches to real GitHub PRs when a remote is added.                                                                                                                                                                                                                                                                                                                          |

Ambiguity flags (PRD §0 "ask, don't assume"):

1. **Crawl budget** "max 6 pages, max 90 seconds" — interpreted as 6 distinct URLs, each captured on both devices; 90s wall-clock for the crawl step only (PSI runs concurrently and is excluded).
2. **Claim security** — the audit's `claimToken` is set in an httpOnly cookie when the audit is created, so only the browser that started the audit can attach it to an account via the email gate. Anyone else sees the teaser only.
3. **"Report ready" email** — for anonymous audits there is no email until the gate. Proposal: optional "Email me when it's ready" field on the progress screen (`Audit.notifyEmail`); logged-in users always get it.
4. **Privacy/terms pages** need company legal name, contact email and jurisdiction — placeholders until you provide them.
5. Subscription/payments deferred to Phase 2 (see top).

---

## 2. Repo layout at end of Phase 1

```
storelens/
├─ apps/
│  ├─ web/                         Next.js 16 (App Router), Tailwind 4, shadcn/ui
│  │  └─ src/
│  │     ├─ app/
│  │     │  ├─ (marketing)/page.tsx                 landing + URL form (Turnstile)
│  │     │  ├─ bot/page.tsx                         crawler disclosure page
│  │     │  ├─ audits/[id]/page.tsx                 live progress (polling)
│  │     │  ├─ audits/[id]/report/page.tsx          report (teaser → gate → full)
│  │     │  ├─ r/[token]/page.tsx                   shareable read-only report
│  │     │  ├─ r/[token]/print/page.tsx             print layout rendered by worker for PDF
│  │     │  ├─ auth/callback/route.ts               magic-link / OAuth callback + audit claim
│  │     │  ├─ dashboard/page.tsx                   my audits (re-run allowed)
│  │     │  ├─ admin/{page,audits,leads,failed}/    admin panel
│  │     │  ├─ (legal)/{privacy,terms}/page.tsx
│  │     │  └─ api/
│  │     │     ├─ audits/route.ts                   POST create (turnstile → rate limit → 24h cache → enqueue)
│  │     │     ├─ audits/[id]/route.ts              GET status + steps
│  │     │     ├─ audits/[id]/notify/route.ts       PATCH notifyEmail
│  │     │     ├─ audits/[id]/pdf/route.ts          POST request / GET poll
│  │     │     ├─ findings/[id]/progress/route.ts   PATCH checklist state
│  │     │     └─ leads/route.ts                    POST lead → admin email
│  │     ├─ lib/{db,supabase,auth,access,queue,rate-limit,turnstile,email,env}.ts
│  │     └─ components/…
│  └─ worker/                      BullMQ consumers + Playwright
│     ├─ Dockerfile                 mcr.microsoft.com/playwright:v1.64.x-noble
│     ├─ src/
│     │  ├─ index.ts                bootstrap, Sentry, pino, graceful shutdown
│     │  ├─ env.ts                  zod-validated env
│     │  ├─ queues.ts               queue names + zod job payloads (audit, pdf, retention)
│     │  ├─ pipeline/
│     │  │  ├─ run-audit.ts         orchestrator; writes Audit.steps/progress per step
│     │  │  ├─ errors.ts            AuditError + error-code enum
│     │  │  └─ steps/
│     │  │     ├─ 01-validate-url.ts      normalize, DNS resolve, private-range block, ≤5 redirects
│     │  │     ├─ 02-detect-platform.ts   Shopify signals, password page, bot protection, theme, apps
│     │  │     ├─ 03-discover-pages.ts    home → collection → bestseller PDP → cart (+ robots.txt)
│     │  │     ├─ 04-capture.ts           2 devices × pages: screenshots, DomSnapshot, console, weight; cart add + drawer
│     │  │     ├─ 05-performance.ts       PSI mobile+desktop for home + PDP (parallel with 04)
│     │  │     ├─ 06-run-checks.ts        deterministic checks from @storelens/checks
│     │  │     ├─ 07-llm-checks.ts        vision checks via llm module
│     │  │     ├─ 08-score.ts             scoring from @storelens/shared
│     │  │     ├─ 09-fix-guides.ts        template render + batched LLM personalization
│     │  │     └─ 10-persist.ts           findings, evidence crops (sharp), email
│     │  ├─ browser/{manager,ssrf-route,devices,capture}.ts
│     │  ├─ extractor/page-extractor.ts   runs inside the page → DomSnapshot (geometry, text, attrs, selectors)
│     │  ├─ llm/{client,cache,cost,schemas}.ts + prompts/*.v1.md
│     │  ├─ jobs/{pdf,retention}.ts
│     │  ├─ services/{storage,email,psi,robots}.ts
│     │  └─ logger.ts
│     └─ test/
│        ├─ unit/…                   ssrf, url normalize, platform detect, extractor
│        └─ integration/pipeline.test.ts + fixtures/snapshots/<store>/…  (no network)
├─ packages/
│  ├─ shared/      zod schemas (Audit/Finding/Evidence/DomSnapshot/PSI/Job payloads), constants, scoring.ts, fix-guide renderer
│  ├─ db/          prisma/schema.prisma, prisma/migrations/, src/client.ts (adapter-pg singleton)
│  ├─ checks/      src/define-check.ts, registry.ts, lib/ (cheerio helpers, geometry, price regex, known-apps), checks/<category>/<id>.ts, fixtures/, __tests__/
│  └─ ui/          ScoreRing, CategoryBars, FindingCard, EvidenceImage, FixSteps, StatusBadge
├─ scripts/
│  └─ seed/        seed CheckDefinition rows from the checks registry; dev-only demo user/org
├─ docs/           PRD.md, plans/phase-1.md, adr/ADR-00x.md, checks-catalog.md (generated), DEPLOY.md
├─ .github/workflows/ci.yml          lint + typecheck + unit/integration tests on PR; e2e as separate job
├─ docker-compose.yml                postgres:16 + redis:7 (local dev)
├─ turbo.json, pnpm-workspace.yaml, package.json, tsconfig.base.json, eslint.config.js, .prettierrc
├─ .env.example, README.md, .nvmrc
```

Phase 2/3 folders (`apps/shopify-app`, `packages/extensions`) are not created in Phase 1.

---

## 3. Packages

| Workspace         | Runtime deps                                                                                                                                                                    | Dev deps                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| root              | —                                                                                                                                                                               | turbo, typescript 6.0, eslint 9 + typescript-eslint, prettier, vitest, @types/node |
| `packages/shared` | zod                                                                                                                                                                             | —                                                                                  |
| `packages/db`     | @prisma/client, @prisma/adapter-pg, pg                                                                                                                                          | prisma 7.10                                                                        |
| `packages/checks` | cheerio, zod, @storelens/shared                                                                                                                                                 | playwright (fixture capture harness only)                                          |
| `packages/ui`     | react, clsx, tailwind-merge, class-variance-authority, lucide-react                                                                                                             | —                                                                                  |
| `apps/worker`     | bullmq, ioredis, playwright, sharp, @anthropic-ai/sdk, @aws-sdk/client-s3, resend, pino, @sentry/node, ipaddr.js, robots-parser, p-limit, zod                                   | tsx, pino-pretty, vitest                                                           |
| `apps/web`        | next 16, react 19, tailwindcss 4, shadcn/ui (radix), @supabase/ssr, @supabase/supabase-js, bullmq, ioredis, resend, @sentry/nextjs, @marsidev/react-turnstile, next-themes, zod | @playwright/test (e2e), eslint-config-next                                         |

---

## 4. Data model (Prisma) — refinements vs PRD §3

Kept as in PRD unless noted. Additions are marked **+**.

- **User** — id (uuid = Supabase auth user id), email (unique), name?, role (`user|admin`), createdAt
- **Organization** — id, name, ownerId, plan (`free` for now), whiteLabel json? (unused until Phase 4). Every user gets a "Personal" org on first login.
- **Store** — id, orgId **nullable** (anonymous audits), url, domain (unique), platform (`shopify|woocommerce|other|unknown`), shopifyShopDomain?, themeName?, detectedApps json, currency?
- **Audit** — PRD fields **+** `ipHash`, `claimTokenHash`, `userId?`, `notifyEmail?`, `isLimited` (non-Shopify), `steps` json (`[{key,label,status,startedAt?,finishedAt?,message?}]`), `startedAt?`, `finishedAt?`, `llmCostCents`, `apiCostCents` (replaces single `costCents`; both shown in admin), `psi` json, `pdfStatus?`, `pdfKey?`, `expiresAt?` (30 days for anonymous; cleared on claim)
- **AuditPage** — PRD fields **+** `title?`, `httpStatus?`, `captureKey` (DomSnapshot JSON lives in storage, not the row)
- **CheckDefinition** — as PRD. Code in `packages/checks` is the source of truth; `pnpm db:seed` and worker boot upsert rows (id + version).
- **Finding** — PRD fields **+** `category`, `pageType`, `device?`, `title`, `whyItMatters`; `evidence` validated by `EvidenceSchema` = `{ pageUrl, device, selector?, screenshotUrl?, crop?: {x,y,w,h}, metric?: {name,value,unit?,threshold?}, note }[]`
- **FindingProgress** — as PRD, unique (findingId, userId)
- **Lead** — PRD fields (`phone` = phone/WhatsApp) **+** `source`
- **+ LlmCall** — auditId?, checkId?, promptName, promptVersion, model, inputTokens, outputTokens, costCents, latencyMs, cached, ok, error?
- **+ LlmCache** — key (sha256 of checkId + promptVersion + content hash), output json, createdAt
- **Subscription** — deferred to Phase 2

Migrations: a single `0001_init` for Phase 1 (pre-production, so the schema iterates in place until the first deploy; additive migrations after that).

Access control: one helper (`lib/access.ts`) decides what a viewer may see — owner (full), admin (full), share-token visitor (read-only full), anonymous creator holding the claim cookie (teaser + gate), anyone else (404). Every query for user data is scoped by `orgId`/`userId`.

---

## 5. Pipeline specifics

- Devices: mobile 390×844 @2x (iPhone UA), desktop 1440×900 @1x; separate browser contexts; cookies/storage never persisted.
- Request throttle 1/s per audit (navigation + API calls), 90s crawl budget, 6 URLs max; hard job timeout 170s so the whole audit stays < 3 min.
- SSRF: `dns.lookup(all)` → reject private/loopback/link-local/CGNAT/multicast (ipaddr.js); re-validate every redirect hop (≤5) and every Playwright request via `context.route` with a per-host DNS cache; http/https only; blocks `file:`, `data:` navigations.
- Platform detection: homepage HTML + headers (`x-shopid`, `x-shopify-stage`, `cdn.shopify.com`, `Shopify.theme`), then `/products.json` and `/cart.js`. Password page → `PASSWORD_PROTECTED`; Cloudflare/Akamai/PerimeterX challenge → `BOT_PROTECTED`. Installed apps by script hostnames (`packages/checks/src/lib/known-apps.ts`, categories only).
- Page discovery (Shopify): collection from header nav or `/collections.json`; bestseller via `/collections/all?sort_by=best-selling` (first product) → fallback homepage first product link; cart: `POST /cart/add.js` with the first available variant from `/products/<handle>.js`, then `/cart`, then click ATC on the PDP and detect an opened drawer → `cart_drawer` capture.
- Capture per page/device: full-page + above-the-fold screenshots (PNG → WebP), `DomSnapshot` (interesting elements with bounding boxes, visibility, sticky/fixed, text ≤200 chars, attrs, generated unique selector; script hostnames; JSON-LD; meta; Shopify globals), console errors, resource weight via PerformanceResourceTiming.
- PSI: 4 calls (home, PDP × mobile, desktop), 60s timeout, run concurrently with capture; failure → speed checks `not_detectable`.
- Evidence crops: sharp crops the element box (+padding) from the full-page screenshot and composites a highlight rectangle; uploaded alongside full screenshots.
- Error codes: `INVALID_URL, BLOCKED_IP, DNS_FAILED, UNREACHABLE, NOT_HTML, PASSWORD_PROTECTED, BOT_PROTECTED, ROBOTS_DISALLOWED, NO_PRODUCT_FOUND, TIMEOUT, BROWSER_CRASH, INTERNAL` (LLM failures are non-fatal → `not_detectable`).
- 24h cache: `POST /api/audits` for a domain with a `done` audit < 24h old returns that audit for anonymous users; logged-in users may force a re-run.
- Non-Shopify: only `appliesTo: ['*']` checks run; `Audit.isLimited = true`; report banner "Limited audit".

---

## 6. Checks framework

```ts
export default defineCheck({
  id: 'pdp.sticky_atc',
  category: 'mobile_ux',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['shopify', '*'],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 1,
  title: 'Sticky add-to-cart on mobile',
  whyItMatters: '…one sentence…',
  evaluate(ctx): CheckResult { /* pure */ },
  fixGuide: { what, why, steps: [...], freeOption, appOption, measure }, // {{vars}} allowed
});
```

- Helpers in `packages/checks/src/lib/`: cheerio `$` over snapshot HTML, geometry (`isAboveFold`, `isStickyOrFixed`, `tapTargetOk`), text patterns (price, shipping, returns, guarantee), known-apps map.
- Each check: `checks/<category>/<id>.ts` + `__tests__/<id>.test.ts` + `fixtures/<id>/{pass,fail}.html`. A `captureFixture(html, device)` harness runs the real extractor in headless Chromium via `page.setContent` (no network) so geometry-based checks are tested honestly.
- Category weights (editable in `packages/shared/scoring.ts`): Product Page 25, Speed 15, Trust 15, Cart & Checkout 15, AOV Levers 10, Navigation & Discovery 10, Mobile UX 10. Within a category: weight = impact; `warning` = half pass; `not_detectable` excluded. `docs/checks-catalog.md` is generated from the registry.

---

## 7. LLM module (`apps/worker/src/llm/`)

- `callStructured({ promptName, version, schema, images?, text, model, maxTokens, timeoutMs })`: builds the message, parses JSON, validates with zod, **one retry** with the validation error appended, logs an `LlmCall` row (tokens, cost, latency, cached), caches by `sha256(checkId, promptVersion, contentHash(inputs incl. image hashes))`.
- Per-audit cost cap `LLM_MAX_COST_CENTS_PER_AUDIT` (default 10): once hit, remaining LLM checks return `not_detectable` with an explanatory note.
- Prompts as versioned files: `prompts/system.v1.md` (rules from PRD §7), `prompts/home.value_prop_above_fold.v1.md`, `prompts/pdp.description_structure.v1.md`, `prompts/personalize.v1.md`.
- Output schema for checks: `{ status, confidence, evidence: { region, quote?, note }, reasoning (≤300 chars) }`.
- Cost estimate: 2 vision checks × 2 screenshots (~1k tokens each) + ~3k DOM text ≈ 10k input / 1k output on Sonnet 5.5 ≈ $0.03; personalization batch ≈ 6k/2k on Haiku 5.5 ≈ $0.002. PSI is free. Total ≈ $0.04/audit, well under $0.15.
- `LLM_PROVIDER=mock` (tests/E2E only) returns `not_detectable` without network.

---

## 8. Tests & CI

- Vitest projects: `shared` (scoring), `checks` (fixture pass/fail per check), `worker` (unit + pipeline integration over saved snapshots with mocked PSI/LLM/storage), `web` (route-handler unit tests).
- E2E (`apps/web/e2e`, Playwright): web + worker run in `E2E_MODE` against a local fixture "store" (tiny Hono server serving Shopify-like HTML, `/products.json`, `/cart.js`, `/cart/add.js`) with `LLM_PROVIDER=mock`; magic link read from Supabase local stack's mail catcher. Flow: submit → progress → report → email gate → PDF.
- CI (`ci.yml`): `lint`, `typecheck`, `test` on every PR; `e2e` as a separate job (Docker available on GitHub runners for Postgres/Redis/Supabase local).

---

## 9. Order of work (one branch each, merged `--no-ff`)

| #   | Branch / commit                                                          | Deliverable                                                                                           |
| --- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 1   | `chore: monorepo scaffold`                                               | pnpm + turbo, tsconfig, eslint/prettier, vitest, CI, docker-compose, `.env.example`, README, `.nvmrc` |
| 2   | `feat(shared): schemas, constants, scoring`                              | zod schemas, scoring + tests                                                                          |
| 3   | `feat(db): prisma schema + initial migration`                            | schema, client, seed script                                                                           |
| 4   | `feat(checks): framework + fixture harness`                              | `defineCheck`, registry, helpers, `captureFixture`                                                    |
| 5   | `feat(checks): global/speed/trust (10)`                                  | with fixtures + tests                                                                                 |
| 6   | `feat(checks): homepage + collection (8)`                                |                                                                                                       |
| 7   | `feat(checks): product page (14)`                                        |                                                                                                       |
| 8   | `feat(checks): cart + aov (9)`                                           | catalog generator                                                                                     |
| 9   | `feat(worker): bootstrap, SSRF, platform detection`                      |                                                                                                       |
| 10  | `feat(worker): capture, extractor, discovery, cart flow`                 |                                                                                                       |
| 11  | `feat(worker): PSI, run checks, scoring, persistence, evidence crops`    |                                                                                                       |
| 12  | `feat(worker): llm module, llm checks, personalization, cost logging`    |                                                                                                       |
| 13  | `feat(worker): email, PDF job, retention job; pipeline integration test` |                                                                                                       |
| 14  | `feat(web): scaffold, landing, create-audit API, progress page`          | Turnstile, rate limit, 24h cache, enqueue                                                             |
| 15  | `feat(ui,web): report page`                                              | teaser/full, quick wins, AOV, finding cards, evidence, fix steps                                      |
| 16  | `feat(web): auth + claim + dashboard + checklist`                        | Supabase magic link + Google                                                                          |
| 17  | `feat(web): share link, print layout, PDF download, lead form`           | admin notification email                                                                              |
| 18  | `feat(web): admin panel`                                                 | audits, leads, failed, cost per audit                                                                 |
| 19  | `feat(web): legal pages, dark mode, mobile polish, Sentry`               |                                                                                                       |
| 20  | `test(e2e) + docs`                                                       | fixture store, E2E, `DEPLOY.md`, ADRs, acceptance run on 10 real stores                               |

Items 1–13 need no external accounts. Items 14+ need the Supabase project; the acceptance run (20) needs all API keys.

---

## 10. Environment variables (additions vs PRD §11 — will be documented in `.env.example`)

`DIRECT_URL` (Prisma migrations bypassing the pooler), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_PUBLIC_URL`, `ANTHROPIC_FAST_MODEL`, `LLM_MAX_COST_CENTS_PER_AUDIT`, `LLM_PROVIDER` (anthropic|mock), `ADMIN_EMAILS` (bootstraps `role=admin` at first login), `NEXT_PUBLIC_APP_URL`, `CRAWLER_USER_AGENT`, `LOG_LEVEL`.

## 11. What I need from you (not blocking items 1–13)

- Supabase project: URL, anon key, service-role key, `DATABASE_URL` + `DIRECT_URL`, Storage S3 access keys, Resend configured as custom SMTP.
- Redis URL (local Docker or Railway).
- `ANTHROPIC_API_KEY`, `PAGESPEED_API_KEY`, `RESEND_API_KEY` + verified sender domain, Turnstile site/secret keys, `ADMIN_NOTIFY_EMAIL`, `ADMIN_EMAILS`, optional `SENTRY_DSN`.
- App domain (for the bot UA and emails), company legal name + contact for privacy/terms.

## 12. Local machine notes

- Node 26 is installed; `pnpm`, `corepack`, Docker and Homebrew are not. Step 1 needs `npm i -g pnpm@10` (corepack is no longer bundled with Node ≥ 25).
- `docker-compose.yml` is included as requested, but Docker isn't installed here. Options: install OrbStack/Docker Desktop (also enables `supabase start` for local auth + mail catcher), or point local dev at cloud free tiers (Supabase + Railway Redis).
