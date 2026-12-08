import type { Queue } from 'bullmq';
import type { Logger } from 'pino';
import type { Prisma, PrismaClient } from '@storelens/db';
import {
  ACTIVE_AUDIT_STATUSES,
  AUDIT_ERROR_MESSAGES,
  AUDIT_QUEUE,
  RUNNING_AUDIT_STATUSES,
  auditJobId,
  type AuditJobData,
} from '@storelens/shared';
import { abandonedSince } from '../pipeline/repository';
import { captureAuditIssue } from '../sentry';

/** Job states in which BullMQ still holds the audit: waiting its turn, backing off or running. */
const IN_QUEUE = new Set(['waiting', 'delayed', 'prioritized', 'waiting-children', 'active']);

export interface ReconcileResult {
  /** Active audits compared with the queue. */
  checked: number;
  /** Jobs re-created for audits whose job was missing or finished. */
  requeued: number;
  /** Of those, audits whose worker died mid-run (put back in line). */
  restarted: number;
  /** Interrupted audits that had used all their runs: failed (INTERNAL). */
  gaveUp: number;
  /** Audits older than AUDIT_QUEUE.expireAfterMs with no live worker: failed (STALLED). */
  expired: number;
  /**
   * Queued audits whose job failed before it could start them, too recently to try again
   * (AUDIT_QUEUE.failedJobRetryAfterMs).
   */
  deferred: number;
}

export interface ReconcileInput {
  prisma: PrismaClient;
  queue: Queue<AuditJobData>;
  log?: Pick<Logger, 'info' | 'warn' | 'error'>;
  now?: number;
  /** Most audits examined per pass (oldest first); the rest wait for the next pass. */
  batchSize?: number;
  /** Tests only: limit the pass to these stores (the test database is shared). */
  storeIds?: string[];
}

/**
 * Postgres is the source of truth for audits that still need a worker; Redis only delivers them
 * (ADR-016). This pass re-creates the BullMQ job of every active audit the queue no longer holds
 * — Redis lost it, a worker died mid-run and BullMQ gave up on the job, or a run ended without
 * recording an outcome — and fails audits that expired in line or keep killing their worker.
 *
 * Safe to run at any time and from several workers at once: job ids are per audit (adding twice
 * is a no-op) and every row update re-checks that no live worker holds the audit.
 */
export async function reconcileAudits(input: ReconcileInput): Promise<ReconcileResult> {
  const { prisma, queue, log } = input;
  const now = input.now ?? Date.now();
  const scope: Prisma.AuditWhereInput = input.storeIds ? { storeId: { in: input.storeIds } } : {};
  const abandoned = abandonedSince(now);
  const result: ReconcileResult = {
    checked: 0,
    requeued: 0,
    restarted: 0,
    gaveUp: 0,
    expired: 0,
    deferred: 0,
  };

  // 1. Expire what waited too long. Its job, if any, is skipped by the worker's claim.
  const expired = await prisma.audit.updateMany({
    where: {
      ...scope,
      status: { in: [...ACTIVE_AUDIT_STATUSES] },
      createdAt: { lt: new Date(now - AUDIT_QUEUE.expireAfterMs) },
      ...abandoned,
    },
    data: {
      status: 'failed',
      errorCode: 'STALLED',
      errorMessage: AUDIT_ERROR_MESSAGES.STALLED,
      finishedAt: new Date(now),
    },
  });
  result.expired = expired.count;

  // 2. Audits that should be in the queue: queued (past the grace period of the request that is
  // enqueuing it) or claimed by a worker that stopped sending heartbeats.
  const candidates = await prisma.audit.findMany({
    where: {
      ...scope,
      createdAt: { gte: new Date(now - AUDIT_QUEUE.expireAfterMs) },
      OR: [
        { status: 'queued', createdAt: { lt: new Date(now - AUDIT_QUEUE.reconcileGraceMs) } },
        { status: { in: [...RUNNING_AUDIT_STATUSES] }, ...abandoned },
      ],
    },
    select: { id: true, status: true, attempts: true },
    orderBy: { createdAt: 'asc' },
    take: input.batchSize ?? 500,
  });
  result.checked = candidates.length;

  for (const audit of candidates) {
    try {
      await reconcileOne(audit, { prisma, queue, now, abandoned, result });
    } catch (error) {
      // One bad job must not stop the pass; the next pass tries again.
      log?.warn({ err: error, auditId: audit.id }, 'could not reconcile audit');
    }
  }

  if (result.requeued + result.gaveUp + result.expired > 0) {
    log?.info({ ...result }, 'audit queue reconciled');
  }
  return result;
}

async function reconcileOne(
  audit: { id: string; status: string; attempts: number },
  ctx: {
    prisma: PrismaClient;
    queue: Queue<AuditJobData>;
    now: number;
    abandoned: Prisma.AuditWhereInput;
    result: ReconcileResult;
  },
): Promise<void> {
  const { prisma, queue, now, abandoned, result } = ctx;
  const jobId = auditJobId(audit.id);
  const state = await queue.getJobState(jobId);
  if (IN_QUEUE.has(state)) return;
  if (state === 'failed' && audit.status === 'queued') {
    // Every attempt failed before a run claimed the audit: a fault on our side (database,
    // storage, configuration) that uses up no run. Try again only after a pause, so a lasting
    // fault costs one retry per audit every failedJobRetryAfterMs instead of a loop that keeps
    // the worker busy and reports the fault every few seconds.
    const job = await queue.getJob(jobId);
    if (job?.finishedOn && now - job.finishedOn < AUDIT_QUEUE.failedJobRetryAfterMs) {
      result.deferred += 1;
      return;
    }
  }

  // The queue no longer holds it: missing ('unknown'), or finished without an outcome in
  // Postgres (the run died, or failed before it could claim the audit).
  if (audit.attempts >= AUDIT_QUEUE.maxRuns) {
    const gaveUp = await prisma.audit.updateMany({
      where: { id: audit.id, status: { in: [...ACTIVE_AUDIT_STATUSES] }, ...abandoned },
      data: {
        status: 'failed',
        errorCode: 'INTERNAL',
        errorMessage: `Stopped after ${AUDIT_QUEUE.maxRuns} runs: the worker kept stopping mid-audit.`,
        finishedAt: new Date(now),
      },
    });
    if (gaveUp.count === 1) {
      result.gaveUp += 1;
      captureAuditIssue(new Error(`Audit stopped after ${AUDIT_QUEUE.maxRuns} runs`), {
        auditId: audit.id,
        stage: 'reconcile',
        code: 'INTERNAL',
      });
    }
    return;
  }
  if (audit.status !== 'queued') {
    // Back in line, unless a worker claimed it since the query above (fresh heartbeat).
    const restarted = await prisma.audit.updateMany({
      where: { id: audit.id, status: { in: [...RUNNING_AUDIT_STATUSES] }, ...abandoned },
      data: { status: 'queued', progress: 0, steps: [], lastHeartbeatAt: null },
    });
    if (restarted.count === 0) return;
    result.restarted += 1;
  }
  // A finished job keeps its id for days (removeOnComplete/removeOnFail) and would turn the add
  // below into a no-op, so it is removed first (a no-op when the job is missing).
  await queue.remove(jobId);
  await queue.add('audit', { auditId: audit.id }, { jobId });
  result.requeued += 1;
}
