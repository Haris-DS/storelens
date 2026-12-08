/**
 * Audit queue recovery rules (ADR-016), shared by the web app (progress screen, cache, admin
 * warnings) and the worker (claiming an audit, reconciling the queue) so both sides agree on when
 * an audit is waiting, delayed, interrupted or expired.
 *
 * Postgres is the source of truth for which audits still need to run. The BullMQ job in Redis
 * only delivers the audit to a worker and is re-created from the row whenever it goes missing.
 */

/** Statuses of an audit that still needs a worker. */
export const ACTIVE_AUDIT_STATUSES = ['queued', 'crawling', 'analyzing', 'scoring'] as const;
/** Statuses of an audit a worker has claimed and is (or was) running. */
export const RUNNING_AUDIT_STATUSES = ['crawling', 'analyzing', 'scoring'] as const;

export const AUDIT_QUEUE = {
  /** A worker running an audit writes a heartbeat this often. */
  heartbeatIntervalMs: 20_000,
  /** No heartbeat for this long: the worker that claimed the audit is gone. */
  heartbeatStaleMs: 2 * 60_000,
  /**
   * Waiting this long without a live worker, the progress screen says the audit is delayed (still
   * in line). A worker usually starts within 1–3 minutes of a dispatch.
   */
  delayedAfterMs: 5 * 60_000,
  /** The admin overview warns about audits queued this long. */
  warnAfterMs: 10 * 60_000,
  /**
   * An audit that has not finished this long after it was requested, and has no live worker, is
   * failed as STALLED instead of running. Equal to the 24 h report cache.
   */
  expireAfterMs: 24 * 60 * 60_000,
  /** A running worker compares Postgres with the queue this often (and when it starts). */
  reconcileIntervalMs: 5 * 60_000,
  /** Queued audits younger than this are left to the request that is still enqueuing them. */
  reconcileGraceMs: 60_000,
  /**
   * A queued audit whose job failed before any run claimed it (a fault on our side: database,
   * storage, configuration; it uses up no run) gets its job back only this long after that
   * failure. Re-created at once, a lasting fault would loop and be reported every few seconds.
   */
  failedJobRetryAfterMs: 15 * 60_000,
  /**
   * Worker runs per audit, the first one included: transient-error retries and recoveries after
   * a worker died all count. An audit that keeps killing its worker fails instead of looping.
   */
  maxRuns: 3,
} as const;

/** The BullMQ job id of an audit: one job per audit, so enqueuing twice is a no-op. */
export function auditJobId(auditId: string): string {
  return `audit-${auditId}`;
}

export function isActiveAuditStatus(status: string): boolean {
  return (ACTIVE_AUDIT_STATUSES as readonly string[]).includes(status);
}

/**
 * - finished: done or failed;
 * - running: a worker claimed it and its heartbeat is fresh (never delayed or expired);
 * - queued: waiting for a worker, for less than `delayedAfterMs`;
 * - delayed: waiting longer, or its worker stopped mid-run (a worker will restart it);
 * - expired: not finished within `expireAfterMs` and no live worker.
 */
export type AuditLiveness = 'finished' | 'running' | 'queued' | 'delayed' | 'expired';

export interface AuditLivenessInput {
  status: string;
  createdAt: Date;
  lastHeartbeatAt: Date | null;
}

export function auditLiveness(audit: AuditLivenessInput, now: number = Date.now()): AuditLiveness {
  if (!isActiveAuditStatus(audit.status)) return 'finished';
  if (hasLiveHeartbeat(audit.lastHeartbeatAt, now)) return 'running';
  const age = now - audit.createdAt.getTime();
  if (age >= AUDIT_QUEUE.expireAfterMs) return 'expired';
  if (audit.status !== 'queued') return 'delayed';
  return age >= AUDIT_QUEUE.delayedAfterMs ? 'delayed' : 'queued';
}

export function hasLiveHeartbeat(lastHeartbeatAt: Date | null, now: number = Date.now()): boolean {
  return lastHeartbeatAt !== null && now - lastHeartbeatAt.getTime() < AUDIT_QUEUE.heartbeatStaleMs;
}
