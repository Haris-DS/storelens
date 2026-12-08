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
   expired (24 hours, `STALLED`) or used all their runs (`INTERNAL`).
3. **Claim and fencing.** A worker claims an audit before running it: `attempts` goes up by one,
   only while the audit is active, not expired and has runs left (at most 3). Progress, failure
   and requeue writes carry that run number and are ignored once a newer run claimed the audit;
   progress and heartbeat writes are also ignored once the audit is back in line.
   The result is saved in one transaction that first marks the audit done only if it is still
   active: the first run to save wins, so an audit delivered twice ends with one result set and
   one "report ready" email.
4. **Heartbeat.** The running worker writes `lastHeartbeatAt` every 20 seconds and with every
   progress update. Nothing fails an audit whose heartbeat is live.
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
- An audit delivered twice may run twice (duplicate work), but never saves twice.
- A transient retry can double the worst case for a slow store (two 4-minute runs). Work already
  in flight when a run is stopped (for example an AI request) still completes; nothing it
  produces is saved.
- Worker concurrency is unchanged, so no new load test is needed.
- Cost: none. CI's test job gains a Redis service container (GitHub-hosted runner).

## Tests

- `packages/shared/test/audit-queue.test.ts`: queued, delayed, running and expired timings.
- `packages/shared/test/rate-limit.test.ts`: the active-audit limit.
- `apps/worker/test/unit/retry.test.ts`: one retry, the run limit, no retry for merchant-side
  failures, a timed-out run stopped before it can write again.
- `apps/worker/test/db/repository.test.ts`: one result set when an audit runs twice, superseded
  writes ignored, late writes of a run that put its audit back in line dropped, claim and abandon
  rules.
- `apps/worker/test/queue/recovery.test.ts` (Postgres + Redis + the real pipeline): a worker
  killed mid-run with SIGKILL, every Redis job wiped, and a transient failure — each audit
  finishes on the next run with one result set.

## Rollback

Revert the change. Older code ignores the two new columns, so they can stay; there is no data to
migrate back. The 10-minute `STALLED` rule returns with the old code.
