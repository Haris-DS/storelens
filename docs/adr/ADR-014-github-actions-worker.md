# ADR-014: On-demand worker on GitHub Actions

Status: accepted (2026-12-02). Amends ADR-013 (worker host only). Updated 2026-12-03 (minute
budget) and 2026-12-08 (private repository).

## Context

ADR-013 put the worker on a Render Free web service. In production the documented URL
(`https://storelens-worker.onrender.com`) answers `404` with `x-render-routing: no-server`: the
service does not exist, because Render would not create it without a payment card. Audits were
queued in Redis and never processed. Render Free (0.1 CPU / 512 MB) is also too small to run
Chromium reliably against real Shopify stores within the 170s audit budget.

The project must stay at zero cost. The GitHub repository is public, so GitHub-hosted runners
(4 vCPU / 16 GB on `ubuntu-latest`) are free with no minute cap.

## Decision

Run the worker as `.github/workflows/worker.yml`:

- **Trigger:** the web app's `wakeWorker()` calls the GitHub REST API
  (`POST /repos/{repo}/actions/workflows/worker.yml/dispatches`) whenever it enqueues an audit or
  PDF job, when `WORKER_DISPATCH_REPO` and `WORKER_DISPATCH_TOKEN` are set on Vercel. A
  `*/10 * * * *` schedule is the safety net for missed dispatches and runs the daily retention
  job.
- **Lifecycle:** the worker starts normally and exits after the audit and PDF queues have been
  empty for 90s (`WORKER_EXIT_WHEN_IDLE_MS`), or stops taking jobs after 50 minutes
  (`WORKER_MAX_RUNTIME_MS`). Both are unset on every other host, so behaviour there is
  unchanged.
- **Concurrency:** one run at a time (`concurrency: storelens-worker`); a dispatch during a run
  queues one follow-up run.
- **Secrets:** stored as GitHub Actions secrets; GitHub masks their values in logs. The token on
  Vercel is a fine-grained PAT scoped to this repository with "Actions: read and write" only.
- **Public logs:** `LOG_REDACT=true` removes store URLs, report/PDF links and email addresses
  from worker log lines.

## Consequences

- A cold audit waits ~1–2 minutes for the runner to start and install dependencies (Playwright
  browsers are cached). The progress page already tells merchants to expect about 2 minutes.
- GitHub may delay scheduled runs at busy times; dispatches are normally picked up in seconds.
- Free GitHub Actions is fine for pre-launch volume. Commercial launch should move the worker to an
  always-on host (ADR-003); nothing in the code depends on GitHub Actions.
- Error messages can still contain a store hostname (e.g. a navigation error). Store homepages are
  public, but keep this in mind before logging anything else.

## Update (2026-12-03): minute budget

If the repository is private, Actions minutes are metered (GitHub Free: 2,000 Linux minutes
a month). The 10-minute safety-net schedule would have used ~290 minutes a day, so it now runs
once a day (04:05 UTC: retention cleanup + anything a failed dispatch missed), and the worker
exits after 30 s idle instead of 90 s. An audit costs about 2–3 billed minutes; CI about 6
minutes per push. Watch usage in GitHub → Settings → Billing and plans.

## Update (2026-12-08): private repository

The owner made the repository private. GitHub Free now meters Actions: $12 of included compute a
month (about 2,000 Linux minutes), shared by the worker and CI. With no payment method, every run
is blocked once it is used up, until the next billing cycle, and audits wait in the queue.

Measured over the first week of Actions (30 Nov – 7 Dec 2026, about 850 billed minutes, each job
rounded up to a minute): CI about 760, the worker about 70 (about 3.6 minutes per start for an
audit, 2 for the daily run). To keep room for the worker, CI skips pull requests that change only
docs and no longer runs again after a merge to `main` (a pull request's CI already tests its merge
with `main`).

A private repository on GitHub Free also loses branch protection (`main` accepts direct pushes;
pull requests with green CI remain the rule) and GitHub's secret scanning and push protection.
`.github/workflows/secret-scan.yml` runs gitleaks on every pull request's commits instead. Worker
logs are no longer public; `LOG_REDACT=true` stays in case that changes again.
