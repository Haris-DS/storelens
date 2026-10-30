import { Queue, type JobsOptions } from 'bullmq';
import IORedis, { type Redis } from 'ioredis';
import {
  QUEUE_NAMES,
  type AuditJobData,
  type MaintenanceJobData,
  type PdfJobData,
} from '@storelens/shared';

/**
 * ioredis connection for BullMQ. Workers require `maxRetriesPerRequest: null` so blocking
 * commands keep retrying while Redis is unreachable.
 */
export function createRedisConnection(url: string): Redis {
  return new IORedis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
    // Railway/Upstash use TLS URLs (rediss://); ioredis handles the scheme automatically.
  });
}

export const DEFAULT_AUDIT_JOB_OPTIONS: JobsOptions = {
  attempts: 2,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 7 * 24 * 3600, count: 5_000 },
  removeOnFail: { age: 30 * 24 * 3600 },
};

export const DEFAULT_PDF_JOB_OPTIONS: JobsOptions = {
  attempts: 2,
  backoff: { type: 'fixed', delay: 3_000 },
  removeOnComplete: { age: 24 * 3600 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

export interface Queues {
  audit: Queue<AuditJobData>;
  pdf: Queue<PdfJobData>;
  maintenance: Queue<MaintenanceJobData>;
  close(): Promise<void>;
}

export function createQueues(connection: Redis): Queues {
  const audit = new Queue<AuditJobData>(QUEUE_NAMES.audit, {
    connection,
    defaultJobOptions: DEFAULT_AUDIT_JOB_OPTIONS,
  });
  const pdf = new Queue<PdfJobData>(QUEUE_NAMES.pdf, {
    connection,
    defaultJobOptions: DEFAULT_PDF_JOB_OPTIONS,
  });
  const maintenance = new Queue<MaintenanceJobData>(QUEUE_NAMES.maintenance, { connection });
  return {
    audit,
    pdf,
    maintenance,
    async close() {
      await Promise.all([audit.close(), pdf.close(), maintenance.close()]);
    },
  };
}
