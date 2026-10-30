# ADR-013: Free-tier deployment topology

Status: accepted (2026-10-31). Amends ADR-003 for the pre-launch period.

## Context

The owner asked for the Phase 1 build to be live at zero cost before any paid infrastructure is approved. ADR-003 placed the worker and Redis on Railway, which no longer has a free plan (trial credit only). The worker needs a full Chromium (Playwright image) and a BullMQ consumer that is normally always on; free compute plans suspend idle services and meter either instance hours (Render: 750 h/month per workspace) or Redis commands (Upstash: 500K/month).

## Decision

| Component                 | Service                 | Why                                                                                                            |
| ------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `apps/web`                | Vercel Hobby            | Next.js first-class, no idle suspension, generous free quota                                                   |
| `apps/worker`             | Render Free web service | Only free plan that runs an arbitrary Dockerfile; the worker already serves `GET /healthz`, which Render needs |
| Postgres + Auth + Storage | Supabase Free           | Unchanged from ADR-001/002                                                                                     |
| Redis                     | Upstash Free (TLS)      | Public TLS endpoint reachable from both Vercel and Render                                                      |
| Captcha                   | Cloudflare Turnstile    | Free; production refuses audits without a secret                                                               |

The worker is allowed to sleep. Instead of a keep-alive pinger, the web app pings `WORKER_WAKE_URL` (the worker's health URL) whenever it enqueues an audit or PDF job (`wakeWorker()` in `apps/web/src/lib/queue.ts`). The request is awaited with a 2.5 s timeout — it only needs to reach the host to start a wake-up — and failures are ignored because the job is already durable in Redis. Unset, the variable is a no-op, so the paid topology (ADR-003) is unaffected.

Render's `render.yaml` and Vercel's `apps/web/vercel.json` live in the repository so the deployment is reproducible; secrets are set per environment, never committed.

## Consequences

- A cold audit takes roughly one extra minute while Render boots the Playwright image; the progress page already tells the merchant to expect ~2 minutes.
- A sleeping worker sends no Redis commands, which keeps BullMQ's idle polling inside Upstash's free quota. If the worker is ever kept always-on (cron pinger), move Redis to a plan without a command cap (Redis Cloud 30 MB free or Upstash Fixed).
- Free plans are explicitly not for production: 0.1 CPU / 512 MB for Chromium (`WORKER_CONCURRENCY=1`), Supabase pauses projects after a week of inactivity, Vercel Hobby forbids commercial use. Launch requires moving to the ADR-003 topology or equivalent paid plans; nothing in the code depends on the free-tier choices.
- The daily `retention_cleanup` repeatable job runs whenever the worker is next awake rather than at a fixed time.
