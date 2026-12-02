# Deployment guide (Phase 1)

> Looking for the zero-cost setup? Jump to [Free-tier deployment](#free-tier-deployment-adr-013).

Two deploy targets plus managed services (ADR-002, ADR-003):

| Component                 | Where                         | Notes                                                                                                                                         |
| ------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                | Vercel                        | Next.js 16; root directory `apps/web`, build command `pnpm --filter @storelens/web build` from the repo root (Vercel detects pnpm workspaces) |
| `apps/worker`             | Railway (Docker)              | `apps/worker/Dockerfile`, health check `GET /healthz` on `$PORT`; one service, scale by replicas                                              |
| Postgres + Auth + Storage | Supabase                      | one project                                                                                                                                   |
| Redis                     | Railway Redis                 | private network to the worker; public TLS proxy URL for Vercel                                                                                |
| Email                     | Resend                        | also configured as Supabase custom SMTP                                                                                                       |
| Captcha                   | Cloudflare Turnstile          | site + secret key                                                                                                                             |
| Performance               | Google PageSpeed Insights API | API key with the PageSpeed API enabled                                                                                                        |
| LLM                       | Anthropic                     | API key; models `claude-sonnet-5-5` + `claude-haiku-5-5`                                                                                      |
| Monitoring                | Sentry                        | one project for web, one for worker (or shared DSN)                                                                                           |

## 1. Supabase

1. Create a project. Copy `Project URL`, `anon` key, `service_role` key.
2. Database → Connection string: use the **transaction pooler** (port 6543) as `DATABASE_URL` and the **direct** connection (port 5432) as `DIRECT_URL`.
3. Authentication → Providers: enable **Email** (magic link) and **Google** (add OAuth client ID/secret from Google Cloud; authorized redirect URI is the Supabase callback shown in the dashboard).
4. Authentication → URL configuration: Site URL = `https://<your-domain>`; add `https://<your-domain>/auth/callback` to Redirect URLs.
5. Authentication → SMTP: enable custom SMTP with Resend (`smtp.resend.com`, port 465, user `resend`, password = Resend API key) — Supabase's built-in sender is limited to a few emails per hour.
6. Storage → create bucket `audit-assets`, **public**. Storage → S3 access keys → create a key pair. Note the S3 endpoint `https://<project>.supabase.co/storage/v1/s3` and region.
7. Run migrations from your machine: `DIRECT_URL=... pnpm --filter @storelens/db db:deploy`, then `DATABASE_URL=... pnpm --filter @storelens/scripts seed` (syncs check definitions; the worker also does this at boot).

## 2. Railway

1. New project → **Redis** plugin. Copy the private URL (`redis://default:...@redis.railway.internal:6379`) for the worker and the public TLS URL (`rediss://...`) for Vercel.
2. New service from the GitHub repo. Settings → Build: Dockerfile path `apps/worker/Dockerfile` (root directory = repo root). Health check path `/healthz`.
3. Variables (see `.env.example`): `DATABASE_URL`, `REDIS_URL` (private), `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_FAST_MODEL`, `PAGESPEED_API_KEY`, `STORAGE_DRIVER=s3`, `STORAGE_BUCKET_URL`, `STORAGE_BUCKET=audit-assets`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_URL=https://<project>.supabase.co/storage/v1/object/public/audit-assets`, `RESEND_API_KEY`, `EMAIL_FROM`, `NEXT_PUBLIC_APP_URL`, `CRAWLER_USER_AGENT` (include `+https://<your-domain>/bot`), `SENTRY_DSN`, `WORKER_CONCURRENCY=2`, `NODE_ENV=production`, `LOG_FORMAT=json`.
4. Resources: 2 vCPU / 2 GB is comfortable for concurrency 2 (Chromium ≈ 400–600 MB per audit).

## 3. Vercel

1. Import the repo; framework Next.js; root directory `apps/web`. `apps/web/vercel.json` sets the install command (`pnpm install --frozen-lockfile`, run at the workspace root) and the build command (`pnpm turbo run build --filter=@storelens/web...`, which generates the Prisma client in `@storelens/db` before `next build`).
2. Environment variables: `DATABASE_URL` (pooler), `REDIS_URL` (public TLS), `AUTH_SECRET` (`openssl rand -base64 32`), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`, `STORAGE_PUBLIC_URL`, `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, optionally `SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_PROJECT` for source maps, `WORKER_WAKE_URL` if the worker sleeps when idle (ADR-013), and the `NEXT_PUBLIC_LEGAL_*` values for the privacy/terms pages.
3. From the CLI (monorepo root): `vercel project add storelens && vercel project update storelens --root-directory apps/web && vercel link --project storelens`, then `vercel env add <NAME> production` per variable and `vercel deploy --prod`.

## 4. Cloudflare Turnstile

Create a widget for your domain (Managed mode). Put the site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (Vercel) and the secret in `TURNSTILE_SECRET_KEY`. Production refuses to start audits without the secret.

## 5. Post-deploy checklist

- [ ] `https://<domain>/bot` loads and matches the UA in `CRAWLER_USER_AGENT`.
- [ ] Worker logs show `check definitions synced` and `worker started`.
- [ ] Run one real audit from the landing page; confirm the progress steps advance and the report renders with evidence crops (Storage public URL correct).
- [ ] Magic link arrives (Resend SMTP) and the audit is claimed on sign-in.
- [ ] Export PDF works (worker can reach `NEXT_PUBLIC_APP_URL/r/<token>/print`).
- [ ] Lead form sends the admin email.
- [ ] Admin panel at `/admin` for `ADMIN_EMAILS` accounts.
- [ ] Acceptance run: `pnpm --filter @storelens/scripts acceptance stores.txt` with 10 real Shopify stores → ≥ 9/10 done, all < 180 s.

## Retention and data

Anonymous audits expire after 30 days (`Audit.expiresAt`); the worker's daily `retention_cleanup` job deletes their storage objects and rows. Claimed audits persist until the owner deletes them.

## Free-tier deployment (ADR-013)

Zero-cost variant for the pre-launch period. Same code, different hosts; the worker is allowed to sleep and is woken by the web app.

| Component                 | Service                          | Free limits that matter                                                                      |
| ------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------- |
| `apps/web`                | Vercel Hobby                     | non-commercial use only                                                                      |
| `apps/worker`             | Render Free web service (Docker) | 0.1 CPU / 512 MB, sleeps after 15 idle min (~1 min to wake), 750 instance-hours per month    |
| Postgres + Auth + Storage | Supabase Free                    | 500 MB DB, 1 GB storage, project pauses after 7 days without activity (restore in dashboard) |
| Redis                     | Upstash Free                     | 500K commands/month — fine while the worker sleeps between audits                            |
| Captcha                   | Cloudflare Turnstile             | free                                                                                         |

Keep every service in one region (we use US East: Vercel `iad1`, Supabase `us-east-1`, Upstash `us-east-1`, Render `virginia`).

1. **Supabase**: follow §1. Use the **transaction pooler** URL (port 6543) for `DATABASE_URL` on both Vercel and Render, and the **session pooler** URL (port 5432) as `DIRECT_URL` for migrations — the direct `db.<ref>.supabase.co` host is IPv6-only on the free plan and unreachable from Render/Vercel. Create the public bucket `audit-assets` and an S3 access key pair (Storage → S3).
2. **Upstash**: create a Redis database (region us-east-1, TLS on) and copy the `rediss://` URL.
3. **Render**: connect the GitHub account once (Dashboard → Settings → Git providers), then either _New → Blueprint_ pointing at this repo (`render.yaml`) or
   `render services create --type web_service --runtime docker --repo https://github.com/<owner>/storelens --branch main --dockerfile-path apps/worker/Dockerfile --health-check-path /healthz --plan free --region virginia --name storelens-worker --env-var KEY=VALUE ...`. Secrets to set: everything marked `sync: false` in `render.yaml`. Set `WORKER_CONCURRENCY=1` (512 MB). Note the service URL `https://storelens-worker.onrender.com`.
4. **Vercel**: follow §3 and add `WORKER_WAKE_URL=https://storelens-worker.onrender.com/healthz`. Then set `NEXT_PUBLIC_APP_URL` on both hosts to the Vercel production URL and put it in `CRAWLER_USER_AGENT` (`+https://<app>/bot`) on Render.
5. **Turnstile**: production refuses audits without `TURNSTILE_SECRET_KEY`. Create a Managed widget for the Vercel domain. Until then Cloudflare's documented always-pass test keys (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`) make the flow work with the captcha effectively disabled — acceptable for a private preview only.
6. Optional later: `ANTHROPIC_API_KEY` + `LLM_PROVIDER=anthropic` (AI checks are `not_detectable` with `mock`), `PAGESPEED_API_KEY`, Resend SMTP, Sentry.

Cold path: visitor starts an audit → Vercel enqueues the job and pings the worker → Render boots the image (~1 min) → the worker drains the queue → the progress page shows the steps. If the worker never wakes, check that `WORKER_WAKE_URL` is set on Vercel and that Render shows the service as live rather than suspended (instance hours exhausted).

## On-demand worker on GitHub Actions (ADR-014)

Replaces the Render worker (it was never created: Render requires a card). Zero cost because the
repository is public.

1. **GitHub → Settings → Secrets and variables → Actions → Secrets.** Add the worker values
   (the same ones the worker needs on any host): `DATABASE_URL` (Supabase session pooler, port
   5432), `REDIS_URL` (Upstash `rediss://…`), `STORAGE_BUCKET_URL`, `STORAGE_ACCESS_KEY`,
   `STORAGE_SECRET_KEY` (Supabase Storage → S3 connection), and `PAGESPEED_API_KEY`. Optional:
   `STORAGE_PUBLIC_URL`, `STORAGE_REGION`, `STORAGE_BUCKET`, `RESEND_API_KEY`, `EMAIL_FROM`,
   `ADMIN_NOTIFY_EMAIL`, `SENTRY_DSN`, `CRAWLER_USER_AGENT`, `ANTHROPIC_API_KEY`.
2. **Variables tab (optional):** `NEXT_PUBLIC_APP_URL` (defaults to the Vercel production URL) and
   `LLM_PROVIDER` (`mock` by default; the two AI-judged checks are then "not verifiable", never
   guessed).
3. **PageSpeed key (free):** Google Cloud console → APIs & Services → enable "PageSpeed Insights
   API" → Credentials → Create API key → restrict it to that API. No billing account is needed.
   Without it the 8 speed checks are skipped (Google rejects keyless calls with HTTP 429).
4. **Dispatch token:** GitHub → Settings → Developer settings → Fine-grained tokens → repository
   access "Only select repositories: storelens" → permission **Actions: Read and write** (nothing
   else). Put it on Vercel (Production) as `WORKER_DISPATCH_TOKEN`, and set
   `WORKER_DISPATCH_REPO=Haris-DS/storelens`. Remove `WORKER_WAKE_URL` (it points to a Render
   service that does not exist).
5. Add the repository **variable** `WORKER_ENABLED=true` (until then the workflow is skipped, so
   the schedule never fails while secrets are missing).
6. Redeploy Vercel, then **Actions → Worker → Run workflow** once to check the secrets: the run
   fails fast with a list of anything missing.
7. Run an audit on the live site and watch **Actions → Worker**: a run starts within seconds,
   processes the audit and exits about 90 seconds after the queue empties.

## Free AI (Gemini) for the AI-judged checks

1. Copy your Google AI Studio key (the same one Vercel uses as `GOOGLE_GENERATIVE_AI_API_KEY`;
   create one free at aistudio.google.com → Get API key).
2. GitHub → Settings → Secrets and variables → Actions → **New repository secret**:
   `GOOGLE_GENERATIVE_AI_API_KEY`. The worker then uses Gemini automatically (no code change);
   without it the AI-judged checks stay "not verifiable". Optional variable `GEMINI_MODEL` pins a
   model; otherwise the newest Flash model your key can use is picked, with Flash-Lite as
   fallback when the free tier is busy. Free-tier calls cost nothing.

## Developer shown in reports ("Your growth plan")

Optional Vercel variables (Production), then redeploy:

- `DEVELOPER_NAME` — e.g. your name; reports then say "Hire <name>".
- `DEVELOPER_TITLE` — defaults to "Shopify developer & CRO specialist".
- `DEVELOPER_BOOKING_URL` — https link (calendar, WhatsApp, contact page). Without it the
  button opens the report's request form.
- `DEVELOPER_PHOTO_URL` — https link to a square photo.

## More free AI providers (fallback chain)

The worker uses every free AI provider that has a key, in this order, moving on when one is
rate-limited or down: **Gemini** (vision; `GOOGLE_GENERATIVE_AI_API_KEY`) → **OpenRouter free
models** (vision via the free router; `OPENROUTER_API_KEY`, free key at openrouter.ai/keys) →
**Groq** (fast text models; `GROQ_API_KEY`, free key at console.groq.com/keys). Add any of them as
GitHub Actions secrets; one is enough. Optional variables: `GEMINI_MODEL`, `OPENROUTER_MODEL`
(default `openrouter/free`), `GROQ_MODEL` (default `llama-3.3-70b-versatile`), `GROQ_VISION=true`
for a Groq vision model. If every provider fails, AI-judged checks are "not verifiable" and the
rest of the audit is unaffected.
