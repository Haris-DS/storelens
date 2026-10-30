import * as Sentry from '@sentry/node';
import { Worker, type Job } from 'bullmq';
import { ALL_CHECKS } from '@storelens/checks';
import { disconnectPrisma, getPrisma, syncCheckDefinitions } from '@storelens/db';
import {
  AuditJobDataSchema,
  MaintenanceJobDataSchema,
  PdfJobDataSchema,
  QUEUE_NAMES,
  type AuditJobData,
  type MaintenanceJobData,
  type PdfJobData,
} from '@storelens/shared';
import { getEnv } from './env.js';
import { startHealthServer, type HealthState } from './health.js';
import { logger } from './logger.js';
import { createQueues, createRedisConnection } from './queues.js';
import { runAuditJob } from './pipeline/run-audit.js';
import { runMaintenanceJob } from './jobs/maintenance.js';
import { runPdfJob } from './jobs/pdf.js';

async function main(): Promise<void> {
  const env = getEnv();

  if (env.SENTRY_DSN) {
    Sentry.init({ dsn: env.SENTRY_DSN, environment: env.NODE_ENV, tracesSampleRate: 0.1 });
  }

  const prisma = getPrisma();
  const synced = await syncCheckDefinitions(
    prisma,
    ALL_CHECKS.map((c) => c.meta),
  );
  logger.info(synced, 'check definitions synced');

  const connection = createRedisConnection(env.REDIS_URL);
  const queues = createQueues(connection);

  // Daily retention cleanup (PRD §8: delete anonymous audits after 30 days).
  await queues.maintenance.upsertJobScheduler(
    'retention-cleanup-daily',
    { pattern: '0 0 4 * * *', tz: 'UTC' },
    { name: 'retention_cleanup', data: { task: 'retention_cleanup' } },
  );

  const health: HealthState = { ready: false, activeJobs: 0, startedAt: new Date().toISOString() };
  const server = startHealthServer(env.PORT, health, logger);

  const track =
    <T>(fn: (job: Job<T>) => Promise<unknown>) =>
    async (job: Job<T>) => {
      health.activeJobs += 1;
      try {
        return await fn(job);
      } finally {
        health.activeJobs -= 1;
      }
    };

  const auditWorker = new Worker<AuditJobData>(
    QUEUE_NAMES.audit,
    track(async (job) => {
      const data = AuditJobDataSchema.parse(job.data);
      await runAuditJob({ auditId: data.auditId, job, prisma, env, queues });
    }),
    { connection, concurrency: env.WORKER_CONCURRENCY, lockDuration: 60_000 },
  );

  const pdfWorker = new Worker<PdfJobData>(
    QUEUE_NAMES.pdf,
    track(async (job) => {
      const data = PdfJobDataSchema.parse(job.data);
      await runPdfJob({ auditId: data.auditId, prisma, env });
    }),
    { connection, concurrency: 1, lockDuration: 120_000 },
  );

  const maintenanceWorker = new Worker<MaintenanceJobData>(
    QUEUE_NAMES.maintenance,
    track(async (job) => {
      const data = MaintenanceJobDataSchema.parse(job.data);
      await runMaintenanceJob({ task: data.task, prisma, env });
    }),
    { connection, concurrency: 1 },
  );

  for (const w of [auditWorker, pdfWorker, maintenanceWorker]) {
    w.on('failed', (job, error) => {
      logger.error({ queue: w.name, jobId: job?.id, err: error }, 'job failed');
      Sentry.captureException(error, { tags: { queue: w.name, jobId: job?.id } });
    });
    w.on('error', (error) => logger.error({ queue: w.name, err: error }, 'worker error'));
  }

  health.ready = true;
  logger.info(
    {
      concurrency: env.WORKER_CONCURRENCY,
      checks: ALL_CHECKS.length,
      llm: env.LLM_PROVIDER,
      model: env.ANTHROPIC_MODEL,
    },
    'worker started',
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    health.ready = false;
    logger.info({ signal }, 'shutting down');
    const timeout = setTimeout(() => {
      logger.error('forced exit after shutdown timeout');
      process.exit(1);
    }, 30_000).unref();
    try {
      await Promise.all([auditWorker.close(), pdfWorker.close(), maintenanceWorker.close()]);
      await queues.close();
      await connection.quit();
      await disconnectPrisma();
      server.close();
      await Sentry.flush(2_000);
    } finally {
      clearTimeout(timeout);
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'worker failed to start');
  process.exit(1);
});
