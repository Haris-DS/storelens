# Deployment guide

Production runs on free tiers (ADR-013), with the audit worker on GitHub Actions (ADR-014):

| Component                 | Where                                           | Notes                                                                                                                                                          |
| ------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                | Vercel Hobby                                    | Not connected to Git: deployed with the Vercel CLI from an up-to-date `main`. Each production build applies pending migrations first. Non-commercial use only. |
| `apps/worker`             | GitHub Actions (`.github/workflows/worker.yml`) | Started by the web app whenever it queues a job, plus once a day; exits once the queues are idle. Free while the repository is public.                         |
| Postgres + Auth + Storage | Supabase Free                                   | 500 MB database, 1 GB storage, **no backups**, pauses after 7 days without activity (restore in the dashboard)                                                 |
| Redis (BullMQ queue)      | Upstash Free                                    | 500K commands a month                                                                                                                                          |
| Captcha                   | Cloudflare Turnstile                            | Free. Needs a production widget: with Cloudflare's test keys the form works but stops no bots, so anonymous audits are capped at 20 an hour                    |
| AI                        | Google Gemini API, free tier                    | AI-judged checks (worker) and the assistants (web). Optional fallbacks: OpenRouter, Groq, Claude                                                               |
| Speed data                | Google PageSpeed Insights API                   | Free key; without it the 8 speed checks are "not verifiable"                                                                                                   |
| Exchange rates            | European Central Bank daily reference rates     | Free public feed, no key or account. Shows amounts in other currencies in US dollars (ADR-017); when it is unreachable they show their ISO code instead        |
| Email, payments, errors   | Resend, Stripe, Sentry                          | Optional; each turns on when its keys are set (Sentry and the uptime check: §8)                                                                                |

Keep every service in one region (we use US East: Vercel `iad1`, Supabase `us-east-1`, Upstash `us-east-1`).

## 1. Supabase

1. Create a project. Copy `Project URL`, `anon` key and `service_role` key.
2. Database → Connect: use the **session pooler** (port 5432) for `DATABASE_URL` and `DIRECT_URL` on Vercel and for the worker's `DATABASE_URL`. It allows 15 clients in total on the free plan, which is why each web instance keeps at most 2 connections (`apps/web/src/lib/db.ts`) and the worker 3. The direct `db.<ref>.supabase.co` host is IPv6-only on the free plan and unreachable from Vercel and GitHub Actions.
3. Authentication → Providers: enable **Email** and, optionally, **Google** (OAuth client ID/secret from Google Cloud; the authorized redirect URI is the Supabase callback shown in the dashboard). Make sure **Confirm email** is on: staff roles from `ADMIN_EMAILS` and `SUPER_ADMIN_EMAILS` go only to confirmed addresses, and with confirmation off Supabase counts every new sign-up as confirmed.
4. Authentication → URL configuration: Site URL = `https://<your-domain>`; add `https://<your-domain>/auth/callback` to Redirect URLs.
5. Optional, needs a verified domain: Authentication → SMTP → custom SMTP with Resend (`smtp.resend.com`, port 465, user `resend`, password = Resend API key). Supabase's built-in sender allows only a few emails per hour.
6. Storage → create the **public** bucket `audit-assets`. Storage → S3 access keys → create a key pair. Note the S3 endpoint `https://<project>.supabase.co/storage/v1/s3` and the region.

## 2. Upstash

Create a Redis database (region us-east-1, TLS on) and copy the `rediss://` URL. The web app (Vercel) and the worker (GitHub Actions) use the same URL as `REDIS_URL`.

## 3. Vercel (web app)

1. From the repository root: `vercel project add storelens && vercel project update storelens --root-directory apps/web && vercel link --project storelens`. `apps/web/vercel.json` sets the install command and the build command, which runs `scripts/vercel-migrate.mjs` before the build.
2. Production environment variables (`vercel env add <NAME> production`; see `.env.example` for each one): `DATABASE_URL` and `DIRECT_URL` (session pooler), `REDIS_URL`, `AUTH_SECRET` (`openssl rand -base64 32`), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`, `SUPER_ADMIN_EMAILS`, `STORAGE_PUBLIC_URL`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `WORKER_DISPATCH_REPO`, `WORKER_DISPATCH_TOKEN` (§4), `GOOGLE_GENERATIVE_AI_API_KEY` (assistants), and the `NEXT_PUBLIC_LEGAL_*` company details for /privacy and /terms. Optional: `DEVELOPER_*` (§7), Resend, Stripe, Sentry (§8), Shopify app credentials. `NEXT_PUBLIC_*` values are built into the browser code, so redeploy after changing one.
3. Deploy as described in [Deploying a change](#deploying-a-change).

## 4. Worker on GitHub Actions (ADR-014)

The workflow runs only on this repository, never on forks, and only after step 5. Each run checks out `main`, so merged changes reach the worker without a deploy.

1. **GitHub → Settings → Secrets and variables → Actions → Secrets.** Add the worker values: `DATABASE_URL` (Supabase session pooler, port 5432), `REDIS_URL` (Upstash `rediss://…`), `STORAGE_BUCKET_URL`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` (Supabase Storage → S3 connection) and `PAGESPEED_API_KEY`. Optional: `STORAGE_PUBLIC_URL`, `STORAGE_REGION`, `STORAGE_BUCKET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`, `SENTRY_DSN`, `CRAWLER_USER_AGENT`, and the AI keys in §6.
2. **Variables tab (optional):** `NEXT_PUBLIC_APP_URL` (defaults to the Vercel production URL), `LLM_PROVIDER` (default: `free` when an AI key is set, else `mock`), `GEMINI_MODEL`, and `RETENTION_MODE` (default `report`; `delete` only with the owner's approval, see [Retention and data](#retention-and-data)).
3. **PageSpeed key (free):** Google Cloud console → APIs & Services → enable "PageSpeed Insights API" → Credentials → Create API key → restrict it to that API. No billing account is needed. Without it the 8 speed checks are "not verifiable" (Google rejects keyless calls with HTTP 429).
4. **Dispatch token:** GitHub → Settings → Developer settings → Fine-grained tokens → repository access "Only select repositories: storelens" → permission **Actions: Read and write** (nothing else). Put it on Vercel (Production) as `WORKER_DISPATCH_TOKEN`, and set `WORKER_DISPATCH_REPO=<owner>/storelens`. `WORKER_WAKE_URL` is only for sleep-on-idle hosts; leave it unset.
5. Add the repository **variable** `WORKER_ENABLED=true` (until then the workflow is skipped, so the schedule never fails while secrets are missing).
6. Redeploy Vercel, then **Actions → Worker → Run workflow** once: the run fails fast with a list of any missing secrets.
7. Run an audit on the live site and watch **Actions → Worker**: a run starts within seconds, processes the audit and exits about 30 seconds after the queue empties.

Logs of a public repository are public: the workflow sets `LOG_REDACT=true`, which keeps store URLs, report links and emails out of them, and GitHub masks every secret value. Secrets reach only the two steps that need them (the secrets check and the worker), never dependency installs or third-party actions. Actions are pinned to commit SHAs; Dependabot opens one grouped pull request a week to update them (`.github/dependabot.yml`).

The audit browser renders untrusted pages, so it runs inside Chromium's sandbox: the workflow lifts Ubuntu's block on unprivileged user namespaces first. If the sandbox still cannot start, the run continues with `BROWSER_SANDBOX=false` and shows a warning; look for it after GitHub changes the runner image.

The admin overview (`/admin`) shows when the worker was last started and warns when a dispatch fails, Redis is down or audits have waited more than 10 minutes.

**If the worker cannot run** (a GitHub Actions outage, a used-up minutes quota, dispatch errors), audits are not lost and nothing needs re-running by hand (ADR-016): they stay queued in Postgres, the progress screen says "Still in line", and the next worker run of any kind finishes them — the next audit's dispatch, the daily 04:05 UTC run, or **Actions → Worker → Run workflow** once Actions works again. On start the worker re-creates any job Redis lost and restarts audits whose worker died mid-run. Audits still waiting after 24 hours are failed as `STALLED` and the merchant is asked to run them again.

## 5. Cloudflare Turnstile

Create a widget for your domain (Managed mode). Put the site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the secret in `TURNSTILE_SECRET_KEY` (Vercel), then redeploy. Production refuses anonymous audits without a secret. Cloudflare's documented test keys (`1x00000000000000000000AA` and friends) are accepted so the public audit keeps working, but they always pass and give no bot protection. While production runs on test keys it logs a warning and allows at most 20 anonymous audits an hour across all visitors; signed-in accounts keep their own limit.

## 6. Free AI

The worker uses every free AI provider that has a key, in this order, moving on when one is rate-limited or down: **Gemini** (vision; `GOOGLE_GENERATIVE_AI_API_KEY`, free key at aistudio.google.com) → **OpenRouter free models** (vision via the free router; `OPENROUTER_API_KEY`) → **Groq** (fast text models; `GROQ_API_KEY`). Add any of them as GitHub Actions secrets; one is enough. Optional variables: `GEMINI_MODEL`, `OPENROUTER_MODEL` (default `openrouter/free`), `GROQ_MODEL` (default `llama-3.3-70b-versatile`), `GROQ_VISION=true`. If every provider fails, the AI-judged checks are "not verifiable" and the rest of the audit is unaffected.

The web assistants use `GOOGLE_GENERATIVE_AI_API_KEY` on Vercel (Groq or Claude optional; see `.env.example`).

Free tiers may keep and review what they receive, and Google's terms for the Gemini free tier ask for no personal information. No assistant receives Shopify sales data; `AI_ALLOW_PRIVATE_DATA` only matters if a future feature adds it. Email addresses and phone numbers typed into the assistants are replaced with placeholders before the model is called, and the website assistant's contact form posts straight to `/api/leads`, so the model never sees contact details.

Each web AI feature has a daily budget across all visitors (`apps/web/src/lib/ai/budget.ts`, counted in the `AiUsage` table): 200 website-assistant and 400 report-assistant requests, and 150 new report briefs per UTC day. It keeps many visitors from using up the free quota the audits also need.

## 7. Developer shown in reports ("Your growth plan")

Optional Vercel variables (Production), then redeploy:

- `DEVELOPER_NAME` — e.g. your name; reports then say "Hire <name>".
- `DEVELOPER_TITLE` — defaults to "Shopify developer & CRO specialist".
- `DEVELOPER_BOOKING_URL` — https link (calendar, WhatsApp, contact page). Without it the button opens the report's request form.
- `DEVELOPER_PHOTO_URL` — https link to a square photo.

## 8. Monitoring (optional, free)

- **Uptime:** point a free uptime monitor at `https://<domain>/api/health`. It answers 200 `{"status":"ok"}` when the database and Redis respond within 2 seconds, else 503 `{"status":"degraded"}`, and is never cached. Signed-in staff also see each check, the queue backlog and the worker dispatch status.
- **Errors (Sentry):** set `SENTRY_DSN` on Vercel and as a GitHub Actions secret (worker), and `NEXT_PUBLIC_SENTRY_DSN` on Vercel, then redeploy (the browser DSN is built in). `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` (Vercel, optional) upload source maps during the build. Without a DSN, Sentry stays off. Events never carry headers, cookies, request bodies, query strings, user details or email addresses; worker events also drop store URLs.

## Repository safeguards

The repository is public: its code, history, pull requests and Actions logs can be read by anyone. Secrets live only in Vercel and in GitHub Actions secrets, and security reports are never committed. Rules for agents and people: [`AGENTS.md`](../AGENTS.md).

Checked on 2026-12-08 (Settings → Code security, Settings → Actions):

- Secret scanning and push protection are on, with no alerts. Dependabot alerts and security updates are on. Private vulnerability reporting is on ([`SECURITY.md`](../SECURITY.md)).
- Workflow runs from forks wait for approval for all outside contributors. The default `GITHUB_TOKEN` is read-only, and actions are pinned to commit SHAs.
- CodeQL default setup is available at no cost but is not enabled.

**Secret scan** (`.github/workflows/secret-scan.yml`, logic in `.github/scripts/secret-scan.sh`): gitleaks 8.30.1, checksum-verified, with gitleaks' default rules plus ours in `.gitleaks.toml`: Postgres and Redis URLs with a password, Upstash REST tokens, Supabase secret keys and Turnstile secret keys. Each run first proves that every rule still fires on a sample built at run time and that findings print as `REDACTED`. Then it scans:

- a pull request's commits, judged by the rules on `main`, so a pull request cannot loosen the rules for itself; when it changes the scanning setup, also the whole history with its new rules;
- the commits of every push to `main`;
- by hand, the whole history of every branch: **Actions → Secret scan → Run workflow**.

Exceptions live only in `.gitleaks.toml`; inline `gitleaks:allow` comments and `.gitleaksignore` files are ignored. The scan complements GitHub secret scanning, which checks partner token formats on every push: neither replaces the other.

**Local hook:** `pnpm install` sets `core.hooksPath` to `.githooks` in the clone's shared git config, so every worktree of that clone gets the `pre-push` hook, which refuses pushes to `main`. It catches mistakes only: `git push --no-verify` skips it.

**Branch rules on `main`: enabled on 2026-12-11** with the owner's approval (Settings → Rules → Rulesets → "Protect main", targeting the default branch):

- require a pull request before merging, with 0 approvals (GitHub does not let the only maintainer approve their own pull request), and all review threads resolved;
- require the status checks "Lint, typecheck, test", "End-to-end (web + worker + fixture store)" and "Secret scan (gitleaks)", from GitHub Actions, on a branch that is up to date with `main`;
- block force pushes and deletion;
- an empty bypass list, so the rules also apply to the owner's account and to the agents that use it.

Repository auto-merge is allowed. It waits for the same required checks; which pull requests an agent may auto-merge is set by the owner's policy in [`AGENTS.md`](../AGENTS.md). Check the rules GitHub applies with `gh api repos/Haris-DS/storelens/rules/branches/main`.

**If a secret leaks** (committed, logged or pasted anywhere public): rotate it at the provider first, update it where it is stored (Vercel environment variables, GitHub Actions secrets), redeploy, then check the provider's logs for use. Deleting the commit or rewriting history does not unpublish it.

## Deploying a change

1. Merge the pull request into `main` (CI and the secret scan green, approved by the owner). If other pull requests merged after its CI ran, run the CI steps again on the merge result first.
2. On an up-to-date `main` (`git switch main && git pull`), run `vercel deploy --prod --yes` from the repository root.
3. The build first applies pending migrations to the production database (`scripts/vercel-migrate.mjs`, using `DIRECT_URL`, else `DATABASE_URL`). If a migration fails, the deploy fails and the previous deployment stays live. Preview deploys never migrate; `SKIP_DB_MIGRATE=1` skips the step in an emergency.
   - **If a migration fails**, Prisma records it as failed and applies nothing more until it is resolved (error `P3009` on the next deploy), and the worker takes no job while it is unapplied. Read the error in the build log first. Prisma runs a migration's statements one by one, not in one transaction, so check what it changed before resolving it. When it changed nothing — for example a migration that sets a `lock_timeout` gave up because a long transaction held its table (`canceling statement due to lock timeout`) — mark it rolled back and deploy again: with the production `DIRECT_URL` set in your shell, `pnpm --filter @storelens/db exec prisma migrate resolve --rolled-back <migration_name>`, then `vercel deploy --prod --yes`. Use `--applied` only when every change of the migration is already in the database.
4. The worker needs no deploy: its next run uses the new `main`. After a change to the worker or its workflow, start one run by hand (**Actions → Worker → Run workflow**) and check it finishes green.
   - **When the change adds a migration**, deploy right after merging. Until the deploy has applied it, every worker run stops before taking a job (it compares its migrations with the database's `_prisma_migrations`, ADR-016): the run fails on purpose with "database migrations pending" and a Sentry event, and audits and PDFs wait in the queue. Once the deploy is live, start one worker run by hand (or let the next audit start one) and check it finishes green. No variable needs changing. Keep the window short: the previous web app marks an audit it is watching `STALLED` after 10 minutes.
5. Run the post-deploy checklist below.

Migrations must stay additive (new tables, columns or values; no drops or destructive rewrites) so that the previous release keeps working against the new schema. Anything destructive needs the owner's approval and a backup first.

## Rolling back

- **Web app:** `vercel rollback` returns production to the previous deployment within seconds (Instant Rollback; on the Hobby plan it can only go back to the immediately previous production deployment). After a rollback, new production deploys build but do not go live until you promote one: `vercel promote <deployment-url>`.
- **Further back:** check out the older commit and deploy it (`git switch --detach <sha> && vercel deploy --prod --yes`), then promote it. Because migrations are additive, the older code still runs against the current database. Never roll the database back by hand.
- **Worker:** revert the change on `main` through a pull request; the next run uses it. To stop the worker entirely, set the repository variable `WORKER_ENABLED=false`: queued audits wait in Redis until it is turned back on.
- **Data:** Supabase Free has no backups. Before any risky data change, export the affected tables (`pg_dump --data-only -t '"TableName"'` against `DIRECT_URL`).

## Post-deploy checklist

- [ ] `https://<domain>/api/health` returns 200 `{"status":"ok"}`.
- [ ] `https://<domain>/bot` loads and matches the user agent in `CRAWLER_USER_AGENT`.
- [ ] Run one real audit from the home page: a Worker run starts on GitHub Actions, the progress steps advance, and the report renders with evidence crops (Storage public URL correct).
- [ ] The confirmation email arrives; after you confirm in the browser that ran the audit, the audit is claimed and its report shows every finding, not just the top issues.
- [ ] PDF export works (the worker can reach `NEXT_PUBLIC_APP_URL/r/<token>/print`).
- [ ] The report's request form creates a lead in **Admin → Leads** (and emails the admin when Resend is set).
- [ ] The admin panel at `/admin` opens for `ADMIN_EMAILS` accounts.
- [ ] Acceptance run: `pnpm --filter @storelens/scripts acceptance stores.txt` with 10 real Shopify stores → at least 9/10 done, all under 180 s.

## Retention and data

Anonymous audits expire 30 days after they run (`Audit.expiresAt`). Audits claimed by an account have no expiry and stay until the owner asks for deletion. Sign-in activity is kept for 180 days.

The worker's `retention_cleanup` job enforces this. The worker runs it when it starts and the last successful run is more than 20 hours old; besides the starts for audits, the workflow starts the worker once a day (04:05 UTC). The repository variable `RETENTION_MODE` decides what the job does:

- `report` (the default): counts what is due and deletes nothing.
- `delete` (only with the owner's approval; Supabase Free has no backups): deletes expired anonymous audits in batches (storage objects first, then the rows with their pages, findings and LLM calls), stores left with no owner, audits or merchant data (metrics, experiments, an audit schedule), and sign-in activity older than 180 days. Leads are kept; only their link to the deleted audit is cleared. A run deletes audits for at most 5 minutes and the next run continues.

The admin overview's **Data clean-up (daily)** card shows the last run, its mode and its counts, and flags the job as overdue when no run has succeeded for 48 hours (the worker then also logs a warning, which reaches Sentry when it is set up). To pause deletions, set `RETENTION_MODE` back to `report`.

## History

ADR-003 planned the worker and Redis on Railway, and ADR-013 moved the worker to a Render free web service. Neither is in use: Railway has no free plan, and Render would not create the service without a payment card (ADR-014). `render.yaml` and `apps/worker/Dockerfile` remain for a future container host.
