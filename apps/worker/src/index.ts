import * as Sentry from '@sentry/node';
import { Worker, type Job } from 'bullmq';
import { ALL_CHECKS } from '@storelens/checks';
import { disconnectPrisma, getPrisma, syncCheckDefinitions } from '@storelens/db';
import { pendingMigrations } from '@storelens/db/migrations';
import {
  AUDIT_QUEUE,
  AuditJobDataSchema,
  MaintenanceJobDataSchema,
  PdfJobDataSchema,
  QUEUE_NAMES,
  type AuditJobData,
  type MaintenanceJobData,
  type PdfJobData,
} from '@storelens/shared';
import { getEnv } from './env';
import { startHealthServer, type HealthState } from './health';
import { logger } from './logger';
import { createQueues, createRedisConnection } from './queues';
import { AuditRetryError } from './pipeline/errors';
import { runAuditJob } from './pipeline/run-audit';
import { runMaintenanceJob, scheduleRetentionCatchUp } from './jobs/maintenance';
import { reconcileAudits } from './jobs/reconcile';
import { runPdfJob } from './jobs/pdf';
import { initSentry } from './sentry';

async function main(): Promise<void> {
  const env = getEnv();

  initSentry(env);

  const prisma = getPrisma();
  // The worker runs `main` as soon as it is merged; production applies the migrations only when
  // the web app is deployed. Until then, take no job (they wait in Redis): new code on the old
  // schema would fail every audit (ADR-016).
  const pending = await pendingMigrations(prisma);
  if (pending === null) {
    logger.warn('no migration history in the database (_prisma_migrations); schema not checked');
  } else if (pending.length > 0) {
    logger.fatal(
      { pending },
      'database migrations pending: deploy the web app (it applies them) before the worker runs; no job was taken',
    );
    Sentry.captureMessage(
      `Worker stopped: ${pending.length} database migration(s) pending`,
      'error',
    );
    await Sentry.flush(2_000);
    await disconnectPrisma();
    process.exit(1);
  }
  const synced = await syncCheckDefinitions(
    prisma,
    ALL_CHECKS.map((c) => c.meta),
  );
  logger.info(synced, 'check definitions synced');

  const connection = createRedisConnection(env.REDIS_URL);
  const queues = createQueues(connection);

  // Daily retention cleanup (PRD §8: delete anonymous audits after 30 days). This fires only
  // while a worker is running at 04:00 UTC (always-on hosts); the on-demand worker catches up
  // on start below.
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
      await runPdfJob({
        auditId: data.auditId,
        document: data.document,
        requestedAt: data.requestedAt ? new Date(data.requestedAt) : undefined,
        prisma,
        env,
      });
    }),
    { connection, concurrency: 1, lockDuration: 120_000 },
  );

  const maintenanceWorker = new Worker<MaintenanceJobData>(
    QUEUE_NAMES.maintenance,
    track(async (job) => {
      const data = MaintenanceJobDataSchema.parse(job.data);
      await runMaintenanceJob({ task: data.task, auditIds: data.auditIds, prisma, env });
    }),
    { connection, concurrency: 1 },
  );

  for (const w of [auditWorker, pdfWorker, maintenanceWorker]) {
    w.on('failed', (job, error) => {
      // A transient audit failure BullMQ retries: already logged and reported by the pipeline.
      if (error instanceof AuditRetryError) {
        logger.warn({ queue: w.name, jobId: job?.id, code: error.code }, 'job will be retried');
        return;
      }
      logger.error({ queue: w.name, jobId: job?.id, err: error }, 'job failed');
      const auditId: unknown = (job?.data as { auditId?: unknown } | undefined)?.auditId;
      Sentry.captureException(error, {
        tags: {
          queue: w.name,
          jobId: job?.id,
          ...(typeof auditId === 'string' ? { auditId } : {}),
        },
      });
    });
    w.on('error', (error) => logger.error({ queue: w.name, err: error }, 'worker error'));
  }

  try {
    const catchUp = await scheduleRetentionCatchUp({ prisma, queue: queues.maintenance });
    if (catchUp.queued) logger.info('retention clean-up queued');
  } catch (error) {
    logger.warn({ err: error }, 'could not check the retention clean-up');
  }

  // Postgres is the source of truth for audits waiting on a worker (ADR-016): on start, every 5
  // minutes and before an idle exit, re-create the job of any audit the queue lost.
  let reconciling: Promise<number> | undefined;
  let reconcileFailureReported = false;
  const reconcile = (): Promise<number> => {
    reconciling ??= reconcileAudits({ prisma, queue: queues.audit, log: logger })
      .then((r) => r.requeued)
      .catch((error: unknown) => {
        logger.warn({ err: error }, 'audit queue reconciliation failed');
        // Lost audits are only recovered by this pass: report it, once per worker run.
        if (!reconcileFailureReported) {
          reconcileFailureReported = true;
          Sentry.captureException(error, { tags: { stage: 'reconcile' } });
        }
        return 0;
      })
      .finally(() => {
        reconciling = undefined;
      });
    return reconciling;
  };
  await reconcile();
  const reconcileTimer = setInterval(() => void reconcile(), AUDIT_QUEUE.reconcileIntervalMs);
  reconcileTimer.unref();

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
    clearInterval(reconcileTimer);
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

  // On-demand mode (ADR-014): drain the queues, then exit so the host stops billing/running.
  const idleLimit = env.WORKER_EXIT_WHEN_IDLE_MS;
  const maxRuntime = env.WORKER_MAX_RUNTIME_MS;
  if (idleLimit !== undefined || maxRuntime !== undefined) {
    const startedAt = Date.now();
    let idleSince = Date.now();
    const timer = setInterval(() => {
      void (async () => {
        if (maxRuntime !== undefined && Date.now() - startedAt >= maxRuntime) {
          clearInterval(timer);
          await shutdown('MAX_RUNTIME');
          return;
        }
        if (idleLimit === undefined) return;
        const [a, p, m] = await Promise.all([
          queues.audit.getJobCounts('waiting', 'active', 'delayed', 'prioritized'),
          queues.pdf.getJobCounts('waiting', 'active', 'delayed', 'prioritized'),
          // Not 'delayed': the daily scheduler always keeps tomorrow's run there.
          queues.maintenance.getJobCounts('waiting', 'active', 'prioritized'),
        ]);
        const pending = [...Object.values(a), ...Object.values(p), ...Object.values(m)].reduce(
          (x, y) => x + y,
          0,
        );
        if (pending > 0 || health.activeJobs > 0) idleSince = Date.now();
        else if (Date.now() - idleSince >= idleLimit) {
          // Last look at Postgres: an on-demand worker must not exit while an audit it could run
          // is missing from the queue (the next run may be hours away).
          // A job may also have started while the reconciler ran: shutting down now would cut it
          // off and use up one of its runs.
          if ((await reconcile()) > 0 || health.activeJobs > 0) {
            idleSince = Date.now();
            return;
          }
          clearInterval(timer);
          await shutdown('IDLE');
        }
      })().catch((error: unknown) => logger.warn({ err: error }, 'idle check failed'));
    }, 5_000);
  }
}

main().catch(async (error: unknown) => {
  logger.fatal({ err: error }, 'worker failed to start');
  // No-op unless Sentry was initialised before the failure.
  Sentry.captureException(error, { tags: { stage: 'startup' } });
  await Sentry.flush(2_000).catch(() => undefined);
  process.exit(1);
});
