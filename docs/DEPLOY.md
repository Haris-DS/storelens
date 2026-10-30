# Deployment guide (Phase 1)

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

1. Import the repo; framework Next.js; root directory `apps/web`; install command `pnpm install --frozen-lockfile` (run from the monorepo root — Vercel handles this automatically for pnpm workspaces); build command `pnpm --filter @storelens/web build`.
2. Environment variables: `DATABASE_URL` (pooler), `REDIS_URL` (public TLS), `AUTH_SECRET` (`openssl rand -base64 32`), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`, `STORAGE_PUBLIC_URL`, `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, optionally `SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_PROJECT` for source maps, and the `NEXT_PUBLIC_LEGAL_*` values for the privacy/terms pages.
3. The Prisma client is generated during `pnpm install` via the `@storelens/db` build step; no extra build hook is needed.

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
