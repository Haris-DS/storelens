# Deployment guide

Production runs on free tiers (ADR-013), with the audit worker on GitHub Actions (ADR-014):

| Component                 | Where                                           | Notes                                                                                                                                                          |
| ------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                | Vercel Hobby                                    | Not connected to Git: deployed with the Vercel CLI from an up-to-date `main`. Each production build applies pending migrations first. Non-commercial use only. |
| `apps/worker`             | GitHub Actions (`.github/workflows/worker.yml`) | Started by the web app whenever it queues a job, plus once a day; exits once the queues are idle. Free while the repository is public.                         |
| Postgres + Auth + Storage | Supabase Free                                   | 500 MB database, 1 GB storage, **no backups**, pauses after 7 days without activity (restore in the dashboard)                                                 |
| Redis (BullMQ queue)      | Upstash Free                                    | 500K commands a month                                                                                                                                          |
| Captcha                   | Cloudflare Turnstile                            | Free. Needs a production widget: Cloudflare's test keys keep the form working but stop no bots                                                                 |
| AI                        | Google Gemini API, free tier                    | AI-judged checks (worker) and the assistants (web). Optional fallbacks: OpenRouter, Groq, Claude                                                               |
| Speed data                | Google PageSpeed Insights API                   | Free key; without it the 8 speed checks are "not verifiable"                                                                                                   |
| Email, payments, errors   | Resend, Stripe, Sentry                          | Optional; each turns on when its keys are set                                                                                                                  |

Keep every service in one region (we use US East: Vercel `iad1`, Supabase `us-east-1`, Upstash `us-east-1`).

## 1. Supabase

1. Create a project. Copy `Project URL`, `anon` key and `service_role` key.
2. Database → Connect: use the **session pooler** (port 5432) for `DATABASE_URL` and `DIRECT_URL` on Vercel and for the worker's `DATABASE_URL`. It allows 15 clients in total on the free plan, which is why each web instance keeps at most 2 connections (`apps/web/src/lib/db.ts`) and the worker 3. The direct `db.<ref>.supabase.co` host is IPv6-only on the free plan and unreachable from Vercel and GitHub Actions.
3. Authentication → Providers: enable **Email** and, optionally, **Google** (OAuth client ID/secret from Google Cloud; the authorized redirect URI is the Supabase callback shown in the dashboard). Make sure **Confirm email** is on.
4. Authentication → URL configuration: Site URL = `https://<your-domain>`; add `https://<your-domain>/auth/callback` to Redirect URLs.
5. Optional, needs a verified domain: Authentication → SMTP → custom SMTP with Resend (`smtp.resend.com`, port 465, user `resend`, password = Resend API key). Supabase's built-in sender allows only a few emails per hour.
6. Storage → create the **public** bucket `audit-assets`. Storage → S3 access keys → create a key pair. Note the S3 endpoint `https://<project>.supabase.co/storage/v1/s3` and the region.

## 2. Upstash

Create a Redis database (region us-east-1, TLS on) and copy the `rediss://` URL. The web app (Vercel) and the worker (GitHub Actions) use the same URL as `REDIS_URL`.

## 3. Vercel (web app)

1. From the repository root: `vercel project add storelens && vercel project update storelens --root-directory apps/web && vercel link --project storelens`. `apps/web/vercel.json` sets the install command and the build command, which runs `scripts/vercel-migrate.mjs` before the build.
2. Production environment variables (`vercel env add <NAME> production`; see `.env.example` for each one): `DATABASE_URL` and `DIRECT_URL` (session pooler), `REDIS_URL`, `AUTH_SECRET` (`openssl rand -base64 32`), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`, `SUPER_ADMIN_EMAILS`, `STORAGE_PUBLIC_URL`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `WORKER_DISPATCH_REPO`, `WORKER_DISPATCH_TOKEN` (§4), `GOOGLE_GENERATIVE_AI_API_KEY` (assistants), and the `NEXT_PUBLIC_LEGAL_*` company details for /privacy and /terms. Optional: `DEVELOPER_*` (§7), Resend, Stripe, Sentry, Shopify app credentials.
3. Deploy as described in [Deploying a change](#deploying-a-change).

## 4. Worker on GitHub Actions (ADR-014)

The workflow runs only on this repository, never on forks, and only after step 5. Each run checks out `main`, so merged changes reach the worker without a deploy.

1. **GitHub → Settings → Secrets and variables → Actions → Secrets.** Add the worker values: `DATABASE_URL` (Supabase session pooler, port 5432), `REDIS_URL` (Upstash `rediss://…`), `STORAGE_BUCKET_URL`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` (Supabase Storage → S3 connection) and `PAGESPEED_API_KEY`. Optional: `STORAGE_PUBLIC_URL`, `STORAGE_REGION`, `STORAGE_BUCKET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`, `SENTRY_DSN`, `CRAWLER_USER_AGENT`, and the AI keys in §6.
2. **Variables tab (optional):** `NEXT_PUBLIC_APP_URL` (defaults to the Vercel production URL), `LLM_PROVIDER` (default: `free` when an AI key is set, else `mock`) and `GEMINI_MODEL`.
3. **PageSpeed key (free):** Google Cloud console → APIs & Services → enable "PageSpeed Insights API" → Credentials → Create API key → restrict it to that API. No billing account is needed. Without it the 8 speed checks are "not verifiable" (Google rejects keyless calls with HTTP 429).
4. **Dispatch token:** GitHub → Settings → Developer settings → Fine-grained tokens → repository access "Only select repositories: storelens" → permission **Actions: Read and write** (nothing else). Put it on Vercel (Production) as `WORKER_DISPATCH_TOKEN`, and set `WORKER_DISPATCH_REPO=<owner>/storelens`. `WORKER_WAKE_URL` is only for sleep-on-idle hosts; leave it unset.
5. Add the repository **variable** `WORKER_ENABLED=true` (until then the workflow is skipped, so the schedule never fails while secrets are missing).
6. Redeploy Vercel, then **Actions → Worker → Run workflow** once: the run fails fast with a list of any missing secrets.
7. Run an audit on the live site and watch **Actions → Worker**: a run starts within seconds, processes the audit and exits about 30 seconds after the queue empties.

Logs of a public repository are public: the workflow sets `LOG_REDACT=true`, which keeps store URLs, report links and emails out of them, and GitHub masks every secret value.

## 5. Cloudflare Turnstile

Create a widget for your domain (Managed mode). Put the site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the secret in `TURNSTILE_SECRET_KEY` (Vercel), then redeploy. Production refuses anonymous audits without a secret. Cloudflare's documented test keys (`1x00000000000000000000AA` and friends) are accepted so the public audit keeps working, but they always pass and give no bot protection.

## 6. Free AI

The worker uses every free AI provider that has a key, in this order, moving on when one is rate-limited or down: **Gemini** (vision; `GOOGLE_GENERATIVE_AI_API_KEY`, free key at aistudio.google.com) → **OpenRouter free models** (vision via the free router; `OPENROUTER_API_KEY`) → **Groq** (fast text models; `GROQ_API_KEY`). Add any of them as GitHub Actions secrets; one is enough. Optional variables: `GEMINI_MODEL`, `OPENROUTER_MODEL` (default `openrouter/free`), `GROQ_MODEL` (default `llama-3.3-70b-versatile`), `GROQ_VISION=true`. If every provider fails, the AI-judged checks are "not verifiable" and the rest of the audit is unaffected.

The web assistants use `GOOGLE_GENERATIVE_AI_API_KEY` on Vercel (Groq or Claude optional; see `.env.example`).

Free tiers may keep and review what they receive, and Google's terms for the Gemini free tier ask for no personal information. No assistant receives Shopify sales data; `AI_ALLOW_PRIVATE_DATA` only matters if a future feature adds it.

## 7. Developer shown in reports ("Your growth plan")

Optional Vercel variables (Production), then redeploy:

- `DEVELOPER_NAME` — e.g. your name; reports then say "Hire <name>".
- `DEVELOPER_TITLE` — defaults to "Shopify developer & CRO specialist".
- `DEVELOPER_BOOKING_URL` — https link (calendar, WhatsApp, contact page). Without it the button opens the report's request form.
- `DEVELOPER_PHOTO_URL` — https link to a square photo.

## Deploying a change

1. Merge the pull request into `main` (CI green, approved by the owner).
2. On an up-to-date `main` (`git switch main && git pull`), run `vercel deploy --prod --yes` from the repository root.
3. The build first applies pending migrations to the production database (`scripts/vercel-migrate.mjs`, using `DIRECT_URL`, else `DATABASE_URL`). If a migration fails, the deploy fails and the previous deployment stays live. Preview deploys never migrate; `SKIP_DB_MIGRATE=1` skips the step in an emergency.
4. The worker needs no deploy: its next run uses the new `main`.
5. Run the post-deploy checklist below.

Migrations must stay additive (new tables, columns or values; no drops or destructive rewrites) so that the previous release keeps working against the new schema. Anything destructive needs the owner's approval and a backup first.

## Rolling back

- **Web app:** `vercel rollback` returns production to the previous deployment within seconds (Instant Rollback; on the Hobby plan it can only go back to the immediately previous production deployment). After a rollback, new production deploys build but do not go live until you promote one: `vercel promote <deployment-url>`.
- **Further back:** check out the older commit and deploy it (`git switch --detach <sha> && vercel deploy --prod --yes`), then promote it. Because migrations are additive, the older code still runs against the current database. Never roll the database back by hand.
- **Worker:** revert the change on `main` through a pull request; the next run uses it. To stop the worker entirely, set the repository variable `WORKER_ENABLED=false`: queued audits wait in Redis until it is turned back on.
- **Data:** Supabase Free has no backups. Before any risky data change, export the affected tables (`pg_dump --data-only -t '"TableName"'` against `DIRECT_URL`).

## Post-deploy checklist

- [ ] `https://<domain>/bot` loads and matches the user agent in `CRAWLER_USER_AGENT`.
- [ ] Run one real audit from the home page: a Worker run starts on GitHub Actions, the progress steps advance, and the report renders with evidence crops (Storage public URL correct).
- [ ] The sign-in email arrives and the audit is claimed after you sign in.
- [ ] PDF export works (the worker can reach `NEXT_PUBLIC_APP_URL/r/<token>/print`).
- [ ] The report's request form creates a lead in **Admin → Leads** (and emails the admin when Resend is set).
- [ ] The admin panel at `/admin` opens for `ADMIN_EMAILS` accounts.
- [ ] Acceptance run: `pnpm --filter @storelens/scripts acceptance stores.txt` with 10 real Shopify stores → at least 9/10 done, all under 180 s.

## Retention and data

Anonymous audits expire after 30 days (`Audit.expiresAt`); the worker's daily `retention_cleanup` job removes expired audits with their storage objects, and sign-in events after 180 days. Audits saved to an account persist until the owner asks for deletion.

## History

ADR-003 planned the worker and Redis on Railway, and ADR-013 moved the worker to a Render free web service. Neither is in use: Railway has no free plan, and Render would not create the service without a payment card (ADR-014). `render.yaml` and `apps/worker/Dockerfile` remain for a future container host.
