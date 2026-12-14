import 'server-only';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import {
  QUEUE_NAMES,
  auditJobId,
  type AuditJobData,
  type MaintenanceJobData,
  type PdfJobData,
  type ReportDocument,
} from '@storelens/shared';
import { env } from './env';
import { afterResponse } from './observability';
import { dispatchErrorCode, recordDispatchOutcome, type DispatchOutcome } from './worker-dispatch';

interface QueueBundle {
  /** The shared connection, for health checks (PING). */
  redis: IORedis;
  audit: Queue<AuditJobData>;
  pdf: Queue<PdfJobData>;
  maintenance: Queue<MaintenanceJobData>;
}

type GlobalWithQueues = typeof globalThis & { __storelensQueues?: QueueBundle };

/**
 * BullMQ producers for the web app (ADR-003). A producer should fail fast when Redis is down,
 * so the default maxRetriesPerRequest applies. Cached on globalThis across hot reloads.
 */
export function queues(): QueueBundle {
  const g = globalThis as GlobalWithQueues;
  if (g.__storelensQueues) return g.__storelensQueues;
  const connection = new IORedis(env().REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableOfflineQueue: false,
    lazyConnect: true,
  });
  const bundle: QueueBundle = {
    redis: connection,
    audit: new Queue<AuditJobData>(QUEUE_NAMES.audit, {
      connection,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: { age: 7 * 24 * 3600 },
        removeOnFail: { age: 30 * 24 * 3600 },
      },
    }),
    pdf: new Queue<PdfJobData>(QUEUE_NAMES.pdf, {
      connection,
      defaultJobOptions: {
        attempts: 2,
        removeOnComplete: { age: 24 * 3600 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    }),
    maintenance: new Queue<MaintenanceJobData>(QUEUE_NAMES.maintenance, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600 },
        removeOnFail: { age: 30 * 24 * 3600 },
      },
    }),
  };
  g.__storelensQueues = bundle;
  return bundle;
}

/**
 * Nudge a worker that may be suspended when idle (free-tier hosting, ADR-013). The request only
 * needs to reach the host to trigger a wake-up, so we wait briefly and never fail the caller:
 * the job is already durable in Redis. Awaited (not fire-and-forget) because serverless runtimes
 * may freeze the process as soon as the response is sent.
 */
export async function wakeWorker(): Promise<void> {
  const { WORKER_WAKE_URL: url, WORKER_DISPATCH_REPO: repo, WORKER_DISPATCH_TOKEN: token } = env();
  const calls: Array<Promise<unknown>> = [];
  if (url) {
    calls.push(
      fetch(url, { method: 'GET', signal: AbortSignal.timeout(2_500), cache: 'no-store' }),
    );
  }
  if (repo && token) {
    // On-demand worker (ADR-014). GitHub keeps at most one queued run per concurrency group, so
    // repeated dispatches while a run is active are harmless: that run drains the whole queue.
    calls.push(
      fetch(`https://api.github.com/repos/${repo}/actions/workflows/worker.yml/dispatches`, {
        method: 'POST',
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'x-github-api-version': '2022-11-28',
        },
        body: JSON.stringify({ ref: 'main' }),
        signal: AbortSignal.timeout(2_500),
        cache: 'no-store',
      })
        .then(
          (res): DispatchOutcome =>
            res.ok ? { ok: true } : { ok: false, code: `HTTP_${res.status}` },
          (error: unknown): DispatchOutcome => ({ ok: false, code: dispatchErrorCode(error) }),
        )
        .then((outcome) => {
          if (!outcome.ok) console.error(`[queue] worker dispatch failed: ${outcome.code}`);
          // Recorded (and failures reported to Sentry) after the response: never slows or fails
          // the request that enqueued the job.
          afterResponse(() => recordDispatchOutcome(outcome));
        }),
    );
  }
  // Failures are expected while a worker boots and never fail the caller: the job is durable.
  await Promise.allSettled(calls);
}

/**
 * Enqueue an audit (one job per audit: adding it again is a no-op). If the job is ever lost, the
 * worker's reconciler re-creates it from the Audit row (ADR-016).
 */
export async function enqueueAudit(auditId: string): Promise<string | undefined> {
  const job = await queues().audit.add('audit', { auditId }, { jobId: auditJobId(auditId) });
  await wakeWorker();
  return job.id;
}

/**
 * Queue a render of one document of the report pack (default: the full report). `requestedAt`
 * is the request stamped on the document's row; the worker records the render only while the
 * row still holds it.
 */
export async function enqueuePdf(
  auditId: string,
  document: ReportDocument = 'audit',
  requestedAt?: Date,
): Promise<string | undefined> {
  const job = await queues().pdf.add(
    'pdf',
    { auditId, document, ...(requestedAt ? { requestedAt: requestedAt.toISOString() } : {}) },
    { jobId: `pdf-${auditId}-${document}-${Date.now()}` },
  );
  await wakeWorker();
  return job.id;
}

/**
 * Ask the worker to remove the stored files of deleted audits. Not urgent (the files are
 * unlinked and unguessable), so the worker is not woken: its next run (an audit, or the daily
 * schedule) picks the job up.
 */
export async function enqueueAuditAssetCleanup(auditIds: string[]): Promise<void> {
  for (let i = 0; i < auditIds.length; i += 1000) {
    await queues().maintenance.add('delete_audit_assets', {
      task: 'delete_audit_assets',
      auditIds: auditIds.slice(i, i + 1000),
    });
  }
}
