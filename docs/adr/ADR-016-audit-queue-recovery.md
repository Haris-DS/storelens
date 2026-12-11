# ADR-016: Audit queue recovery (Postgres is the source of truth)

- Status: accepted (2026-12-08)
- Amends: ADR-014 (on-demand worker) and the 10-minute stall rule it relied on

## Context

The worker runs on GitHub Actions only when needed (ADR-014): the web app dispatches a run when it
enqueues an audit, a schedule runs it once a day at 04:05 UTC, and it exits after 30 seconds idle.
Jobs wait in BullMQ on Upstash Redis (free tier).

Before this change:

- the web app failed every audit not finished 10 minutes after it was requested (`STALLED`), and
  the worker skipped those. A failed dispatch, a slow runner queue, a GitHub Actions outage or a
  used-up minutes quota turned every waiting audit into a failure the merchant had to re-run;
- an audit whose worker died mid-run, or whose job Redis lost, was never run again;
- the pipeline caught every error and failed the audit, so BullMQ's second attempt never ran.

Constraints: no new paid service or queue ($0), Supabase Postgres and Upstash Redis on their free
tiers, no assumption that GitHub Actions resumes or replays anything on its own, and queued audits
must never be lost silently.

## Decision

1. **Postgres is the source of truth** for audits that still need a worker (`queued`, `crawling`,
   `analyzing`, `scoring`). The BullMQ job (`audit-<id>`, one per audit) only delivers the audit
   and can be re-created from the row at any time.
2. **Reconciler** (`apps/worker/src/jobs/reconcile.ts`) runs when a worker starts, every
   5 minutes while it runs, and before an on-demand worker exits idle. It re-creates the job of
   every active audit the queue no longer holds (missing, or finished while the row is not),
   puts interrupted audits (no heartbeat for 2 minutes) back in line, and fails audits that
   expired (24 hours, `STALLED`) or used all their runs (`INTERNAL`). A queued audit whose job
   failed before any run claimed it (a fault on our side, such as the database, storage or
   configuration, which uses up no run) gets its job back only 15 minutes after that failure,
   so a lasting fault costs one retry per audit instead of a loop that keeps reporting it.
3. **Claim and fencing.** A worker claims an audit before running it: `attempts` goes up by one,
   only while the audit is active, not expired and has runs left (at most 3), and the new value
   is the run's number (a fencing token). Every write of a run — progress, heartbeat, failure,
   requeue and the result — applies only while that run holds the audit: the audit is running
   (`crawling`, `analyzing` or `scoring`) and `attempts` still equals the run's number
   (`heldBy` in `apps/worker/src/pipeline/repository.ts`). So once another run claimed the audit,
   or the reconciler put it back in line or failed it, nothing the old run writes counts: it
   cannot save a result, fail the audit or put it back in line, and it asks BullMQ for no retry.
   The result is saved in one transaction whose first statement is that conditional update; the
   store, pages and findings are written only if it matched. Two writes that race on the row
   (two saves, or a save and a new claim) are ordered by the row lock, and under Postgres's
   READ COMMITTED the second re-checks the condition after the first commits, so only the first
   to commit applies: an audit delivered twice ends with one result set, from the run that held
   it, and one "report ready" email.
4. **Heartbeat.** The running worker writes `lastHeartbeatAt` every 20 seconds and with every
   progress update. Nothing fails an audit whose heartbeat is live. A heartbeat that no longer
   applies tells the run it lost the audit: it stops at the start of its next step instead of
   crawling on for nothing.
5. **One retry for transient failures.** `TIMEOUT`, `BROWSER_CRASH` and `INTERNAL` put the audit
   back in line and throw to BullMQ (2 attempts, exponential backoff from 5 seconds); the last
   attempt fails the audit with the real code. Merchant-side outcomes (password page, bot wall,
   robots.txt, …) are not retried. When the 4-minute job timer fires, the pipeline it interrupted
   keeps running in the background, so the run is stopped first: it ends at the start of its next
   step and can no longer write progress or save a result.
6. **Waiting is not failing.** After 5 minutes without a worker the progress screen says "Still
   in line" and polls every 30 seconds instead of 2. An audit is failed as `STALLED` only after
   24 hours with no live worker. The admin overview still warns after 10 minutes.
7. **Abuse bound.** Because audits can now wait for hours, an account (or an anonymous IP) can
   have at most 3 audits waiting or running at once; admins are exempt.
8. **No job before the schema.** The worker runs the latest `main` as soon as it is merged, but
   production applies migrations only when the web app is deployed. On start the worker compares
   the migrations it ships with (`packages/db/prisma/migrations`) with the database's
   `_prisma_migrations`; while any is missing it logs the list, reports it to Sentry and exits
   with an error before taking a job. Jobs wait in Redis (audits stay `queued` in Postgres) and
   run on the next worker run after the deploy. No setting has to be changed around a release.

## When GitHub Actions cannot run

Nothing depends on GitHub resuming or replaying runs:

- while no worker can run, audits stay `queued` in Postgres (and in Redis while it keeps them);
  merchants see "Still in line" and can leave an email for the report;
- the next worker run of any kind — the next audit's dispatch, the daily 04:05 UTC run, or
  **Actions → Worker → Run workflow** — re-creates lost jobs and works through the backlog,
  oldest first. No audit has to be re-run by hand;
- an audit still waiting after 24 hours is failed as `STALLED` with a message asking the merchant
  to run it again, which bounds the backlog a long outage can leave.

## Consequences

- Two additive columns, `Audit.attempts` and `Audit.lastHeartbeatAt` (migration
  `20261218000000_audit_queue_recovery`); no existing data changes.
- Load (estimates, not measured): one Postgres update and one query per reconcile pass; one
  heartbeat write per running audit every 20 seconds (at most two audits run at once). Redis is
  touched only for audits queued for over a minute or interrupted — one job-state read each, plus
  a remove and an add when the job has to be re-created — so a pass with no such audit sends no
  Redis commands.
- An audit delivered twice may run twice (duplicate work, cut short by the heartbeat), but never
  saves twice. If the run that holds the audit then fails, the other run's work is not used:
  correctness over saving a run.
- A superseded run's AI cost is not added to the audit's `llmCostCents` (its `LlmCall` rows still
  record it).
- Between a merge that adds a migration and the production deploy, worker runs fail on purpose
  (red runs in Actions, a Sentry event) and take no job. Deploy right after merging, then start
  one worker run (or let the next audit start one). The old web app (before the deploy) still
  marks an audit it is watching `STALLED` after 10 minutes, so keep that window short.
- A transient retry can double the worst case for a slow store (two 4-minute runs). Work already
  in flight when a run is stopped (for example an AI request) still completes; nothing it
  produces is saved.
- Worker concurrency is unchanged, so no new load test is needed.
- Cost: none. CI's test job gains a Redis service container (GitHub-hosted runner).

## Tests

- `packages/shared/test/audit-queue.test.ts`: queued, delayed, running and expired timings.
- `packages/shared/test/rate-limit.test.ts`: the active-audit limit.
- `apps/worker/test/unit/retry.test.ts`: one retry, the run limit, no retry for merchant-side
  failures, a timed-out run stopped before it can write again, a run taken over by another
  worker stopped by its heartbeat with nothing recorded, and no retry or failure from a run that
  lost its audit.
- `apps/worker/test/unit/steps.test.ts`: a superseded run's progress is dropped.
- `apps/worker/test/integration/pipeline.test.ts`: the full pipeline taken over just before it
  saves: no result, failure, retry or email.
- `apps/worker/test/db/repository.test.ts` (Postgres): Worker A goes stale, Worker B claims the
  audit, and every write of A (heartbeat, progress, result, failure, requeue) is refused and
  changes nothing, while B saves once; two racing saves keep one result set; a save racing a new
  claim lets exactly one win; a run whose audit was put back in line (by itself or the
  reconciler) can neither fail nor save it; claim and abandon rules.
- `apps/worker/test/queue/recovery.test.ts` (Postgres + Redis + the real pipeline): a worker
  killed mid-run with SIGKILL, every Redis job wiped, a transient failure — each audit finishes
  on the next run with one result set — and a job that failed before its audit started is
  re-created only after the pause.
- `packages/db/test/migrations.test.ts`: the pending-migration check the worker runs on start, and
  this migration giving up on a locked `Audit` table without changing it.

## Rollback

Revert the change. Older code ignores the two new columns, so they can stay; there is no data to
migrate back. The 10-minute `STALLED` rule returns with the old code.

The migration was checked on a copy of production's migration level: it adds both columns with
a constant default (no table rewrite, no backfill) and applies cleanly after
`20261217000000_ai_usage`. Prisma runs a migration's statements one by one, not in one
transaction (checked with Prisma 7.10.1 on PostgreSQL 16: a later statement that failed left the
earlier ones applied), so:

- both columns are added by one `ALTER TABLE`, which applies completely or not at all;
- it sets `lock_timeout` to 10 seconds first. That is a session setting, so it does apply to the
  statement after it (checked the same way). If a long transaction holds the `Audit` table, the
  migration gives up instead of waiting while every other query on the table queues behind it.
  The deploy then fails and the previous deployment stays live, nothing has changed, and Prisma
  records the migration as failed: mark it rolled back and deploy again
  ([DEPLOY.md](../DEPLOY.md#deploying-a-change), "If a migration fails"). Until then the worker
  takes no job (the migration is still pending).
