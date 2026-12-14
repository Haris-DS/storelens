import 'server-only';
import type { Queue } from 'bullmq';
import { AUDIT_QUEUE } from '@storelens/shared';
import { db } from './db';
import { env } from './env';
import { queues } from './queue';
import { readDispatchStatus, type WorkerDispatchStatus } from './worker-dispatch';

/** Each dependency gets this long before it counts as down: a monitor must get a quick answer. */
const PROBE_TIMEOUT_MS = 2_000;

export interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  /** Error class or code (`TIMEOUT`, `ECONNREFUSED`, `P1001`): never a message. */
  error?: string;
}

export interface HealthChecks {
  status: 'ok' | 'degraded';
  db: ProbeResult;
  redis: ProbeResult;
}

export interface QueueBacklog {
  waiting: number;
  /** Age of the oldest waiting job; null when nothing waits. */
  oldestWaitingSeconds: number | null;
}

/** Staff-only view: everything an operator needs, nothing secret. */
export interface HealthDetails extends HealthChecks {
  checkedAt: string;
  commit: string | null;
  queues: { audit: QueueBacklog; pdf: QueueBacklog } | null;
  workerDispatch: { configured: boolean; status: WorkerDispatchStatus | null };
}

class ProbeTimeout extends Error {
  override readonly name = 'ProbeTimeout';
}

function probeErrorCode(error: unknown): string {
  if (error instanceof ProbeTimeout) return 'TIMEOUT';
  if (error instanceof Error) {
    const code = 'code' in error ? error.code : undefined;
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,39}$/.test(code)) return code;
    if (/^[A-Za-z]{1,40}$/.test(error.name)) return error.name;
  }
  return 'ERROR';
}

/** `fn()`, or a ProbeTimeout after `timeoutMs`. A late settlement of `fn()` is ignored safely. */
export async function withDeadline<T>(
  fn: () => Promise<T>,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<T> {
  const attempt = Promise.resolve().then(fn);
  attempt.catch(() => undefined); // a late rejection must not become an unhandled rejection
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ProbeTimeout()), timeoutMs);
  });
  try {
    return await Promise.race([attempt, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Time one dependency check; failures and timeouts become `{ ok: false, error }`. */
export async function probe(
  check: () => Promise<unknown>,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<ProbeResult> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  try {
    await withDeadline(check, timeoutMs);
    return { ok: true, latencyMs: elapsed() };
  } catch (error) {
    return { ok: false, latencyMs: elapsed(), error: probeErrorCode(error) };
  }
}

async function pingRedis(): Promise<void> {
  const { audit, redis } = queues();
  await audit.waitUntilReady(); // opens the lazy connection shared by all producers
  const reply = await redis.ping();
  if (reply !== 'PONG') throw new Error('Unexpected PING reply');
}

/** The checks behind the public status: the database and Redis (the audit queue). */
export async function runHealthChecks(): Promise<HealthChecks> {
  const [database, redis] = await Promise.all([
    probe(() => db().$queryRaw`SELECT 1`),
    probe(pingRedis),
  ]);
  return { status: database.ok && redis.ok ? 'ok' : 'degraded', db: database, redis };
}

async function backlog(queue: Queue, now: number): Promise<QueueBacklog> {
  const [waiting, [oldest]] = await Promise.all([
    queue.getWaitingCount(),
    queue.getJobs(['waiting'], 0, 0, true),
  ]);
  return {
    waiting,
    oldestWaitingSeconds: oldest ? Math.max(0, Math.round((now - oldest.timestamp) / 1000)) : null,
  };
}

/** Queue depth and age of the oldest waiting job, or null when Redis does not answer in time. */
export async function loadQueueBacklog(
  now = Date.now(),
): Promise<{ audit: QueueBacklog; pdf: QueueBacklog } | null> {
  try {
    return await withDeadline(async () => {
      const { audit, pdf } = queues();
      const [a, p] = await Promise.all([backlog(audit, now), backlog(pdf, now)]);
      return { audit: a, pdf: p };
    });
  } catch {
    return null;
  }
}

/** Staff-only details: dependency checks, queue backlog, worker dispatch status and commit. */
export async function loadHealthDetails(checks: HealthChecks): Promise<HealthDetails> {
  const { WORKER_DISPATCH_REPO, WORKER_DISPATCH_TOKEN } = env();
  const [backlogs, dispatch] = await Promise.all([
    checks.redis.ok ? loadQueueBacklog() : Promise.resolve(null),
    checks.db.ok ? readDispatchStatus() : Promise.resolve(null),
  ]);
  return {
    ...checks,
    checkedAt: new Date().toISOString(),
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    queues: backlogs,
    workerDispatch: {
      configured: Boolean(WORKER_DISPATCH_REPO && WORKER_DISPATCH_TOKEN),
      status: dispatch,
    },
  };
}

/**
 * Response body for /api/health. The public answer is only `{ status }` (for an uptime monitor);
 * staff get the details too.
 */
export function healthBody(
  checks: HealthChecks,
  details: HealthDetails | null,
): { status: HealthChecks['status'] } | HealthDetails {
  return details ?? { status: checks.status };
}

/** What the admin overview needs to tell whether audits are being picked up. */
export interface WorkerStatusView {
  dispatchConfigured: boolean;
  dispatch: WorkerDispatchStatus | null;
  /** The audit queue; null when Redis did not answer. */
  backlog: QueueBacklog | null;
  /** Audits created in the last 24 h still queued after AUDIT_QUEUE.warnAfterMs; null when unknown. */
  stuckQueued: { count: number; oldestCreatedAt: Date | null } | null;
}

export type WorkerWarning =
  | {
      kind: 'dispatch_failing';
      failures: number;
      code: string | null;
      lastFailureAt: string | null;
      lastSuccessAt: string | null;
    }
  | { kind: 'redis_unreachable' }
  | { kind: 'queue_backlog'; waiting: number; oldestWaitingSeconds: number }
  | { kind: 'stuck_audits'; count: number; oldestCreatedAt: Date | null };

async function loadStuckQueuedAudits(now: Date): Promise<WorkerStatusView['stuckQueued']> {
  const where = {
    status: 'queued' as const,
    createdAt: {
      lt: new Date(now.getTime() - AUDIT_QUEUE.warnAfterMs),
      gte: new Date(now.getTime() - 24 * 3_600_000),
    },
  };
  try {
    const [count, oldest] = await Promise.all([
      db().audit.count({ where }),
      db().audit.findFirst({ where, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    ]);
    return { count, oldestCreatedAt: oldest?.createdAt ?? null };
  } catch {
    return null;
  }
}

/** Worker dispatch, queue and stuck-audit status for the admin overview. Never throws. */
export async function loadWorkerStatus(now = new Date()): Promise<WorkerStatusView> {
  const { WORKER_DISPATCH_REPO, WORKER_DISPATCH_TOKEN } = env();
  const [dispatch, backlogs, stuckQueued] = await Promise.all([
    readDispatchStatus(),
    loadQueueBacklog(now.getTime()),
    loadStuckQueuedAudits(now),
  ]);
  return {
    dispatchConfigured: Boolean(WORKER_DISPATCH_REPO && WORKER_DISPATCH_TOKEN),
    dispatch,
    backlog: backlogs?.audit ?? null,
    stuckQueued,
  };
}

/** Problems worth a warning: the last dispatch failed, Redis is down, or audits wait > 10 min. */
export function workerWarnings(view: WorkerStatusView): WorkerWarning[] {
  const warnings: WorkerWarning[] = [];
  const dispatch = view.dispatch;
  if (view.dispatchConfigured && dispatch && dispatch.consecutiveFailures > 0) {
    warnings.push({
      kind: 'dispatch_failing',
      failures: dispatch.consecutiveFailures,
      code: dispatch.lastErrorCode,
      lastFailureAt: dispatch.lastFailureAt,
      lastSuccessAt: dispatch.lastSuccessAt,
    });
  }
  const backlog = view.backlog;
  if (!backlog) warnings.push({ kind: 'redis_unreachable' });
  else if (
    backlog.oldestWaitingSeconds !== null &&
    backlog.oldestWaitingSeconds * 1000 > AUDIT_QUEUE.warnAfterMs
  ) {
    warnings.push({
      kind: 'queue_backlog',
      waiting: backlog.waiting,
      oldestWaitingSeconds: backlog.oldestWaitingSeconds,
    });
  }
  if (view.stuckQueued && view.stuckQueued.count > 0) {
    warnings.push({ kind: 'stuck_audits', ...view.stuckQueued });
  }
  return warnings;
}
