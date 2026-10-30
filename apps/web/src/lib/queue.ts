import 'server-only';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { QUEUE_NAMES, type AuditJobData, type PdfJobData } from '@storelens/shared';
import { env } from './env';

interface QueueBundle {
  audit: Queue<AuditJobData>;
  pdf: Queue<PdfJobData>;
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
  };
  g.__storelensQueues = bundle;
  return bundle;
}

export async function enqueueAudit(auditId: string): Promise<string | undefined> {
  const job = await queues().audit.add('audit', { auditId }, { jobId: `audit-${auditId}` });
  return job.id;
}

export async function enqueuePdf(auditId: string): Promise<string | undefined> {
  const job = await queues().pdf.add('pdf', { auditId }, { jobId: `pdf-${auditId}-${Date.now()}` });
  return job.id;
}
