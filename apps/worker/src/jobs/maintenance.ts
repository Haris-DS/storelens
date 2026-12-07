import * as Sentry from '@sentry/node';
import type { Queue } from 'bullmq';
import { ALL_CHECKS } from '@storelens/checks';
import { syncCheckDefinitions, toJsonValue, type PrismaClient } from '@storelens/db';
import {
  AUTH_EVENT_RETENTION_DAYS,
  RETENTION_STATUS_KEY,
  isRetentionDue,
  isRetentionOverdue,
  parseRetentionStatus,
  type MaintenanceJobData,
  type RetentionCounts,
  type RetentionMode,
  type RetentionStatus,
} from '@storelens/shared';
import type { Env } from '../env';
import { logger } from '../logger';
import { createStorage, type Storage } from '../services/storage';

export interface RunMaintenanceJobInput {
  task: MaintenanceJobData['task'];
  prisma: PrismaClient;
  env: Env;
  storage?: Storage;
  now?: () => Date;
}

/** Audits deleted per query; a run keeps going until nothing is due or the budget is spent. */
const RETENTION_BATCH = 200;
/** One run stays well inside the worker's on-demand lifetime; the next run continues. */
const RETENTION_TIME_BUDGET_MS = 5 * 60_000;

const DAY_MS = 86_400_000;

/** Anonymous audits past their expiry date (claimed audits have a user and no expiry). */
function expiredAuditWhere(now: Date) {
  return { expiresAt: { lt: now }, userId: null };
}

/**
 * Stores nobody owns and nothing refers to any more. Stores with merchant data (entered
 * metrics, experiments, an audit schedule) are kept even without audits.
 */
const ORPHAN_STORE_WHERE = {
  orgId: null,
  audits: { none: {} },
  metrics: { is: null },
  experiments: { none: {} },
  schedule: { is: null },
};

async function readRetentionStatus(prisma: PrismaClient): Promise<RetentionStatus | null> {
  const row = await prisma.platformSetting.findUnique({ where: { key: RETENTION_STATUS_KEY } });
  return row ? parseRetentionStatus(row.value) : null;
}

/** Best effort: a failure to record must never fail the clean-up itself. */
async function writeRetentionStatus(prisma: PrismaClient, status: RetentionStatus): Promise<void> {
  const value = toJsonValue(status);
  try {
    await prisma.platformSetting.upsert({
      where: { key: RETENTION_STATUS_KEY },
      create: { key: RETENTION_STATUS_KEY, value },
      update: { value },
    });
  } catch (error) {
    logger.warn({ err: error }, 'could not record the retention run');
  }
}

function errorLabel(error: unknown): string {
  const e = error instanceof Error ? error : new Error(String(error));
  return `${e.name}: ${e.message}`.slice(0, 300);
}

/** What is due for deletion right now. Stores whose audits are all expiring count as orphans. */
async function countDue(prisma: PrismaClient, now: Date): Promise<RetentionCounts> {
  const expired = expiredAuditWhere(now);
  const [expiredAudits, expiredWithLeads, orphanStores, oldAuthEvents] = await Promise.all([
    prisma.audit.count({ where: expired }),
    prisma.audit.count({ where: { ...expired, leads: { some: {} } } }),
    prisma.store.count({ where: { ...ORPHAN_STORE_WHERE, audits: { every: expired } } }),
    prisma.authEvent.count({
      where: { createdAt: { lt: new Date(now.getTime() - AUTH_EVENT_RETENTION_DAYS * DAY_MS) } },
    }),
  ]);
  return { expiredAudits, expiredWithLeads, orphanStores, oldAuthEvents, deletedAudits: 0 };
}

/**
 * Retention (privacy page): anonymous audits carry `expiresAt` (30 days). In `delete` mode
 * expired audits have their storage objects removed, then the rows are deleted (pages,
 * findings and LLM calls cascade; leads are kept with their audit link cleared). Stores left
 * without an owner, audits or merchant data go too, and so does sign-in activity older than
 * 180 days. In `report` mode (the default) nothing is deleted: the run only counts what is due.
 * Every run is recorded under RETENTION_STATUS_KEY for the admin console.
 */
export async function runRetentionCleanup(
  input: Omit<RunMaintenanceJobInput, 'task'> & { mode?: RetentionMode },
): Promise<RetentionCounts & { mode: RetentionMode }> {
  const mode = input.mode ?? input.env.RETENTION_MODE ?? 'report';
  const log = logger.child({ job: 'retention_cleanup', mode });
  const clock = input.now ?? (() => new Date());
  const now = clock();
  const previous = await readRetentionStatus(input.prisma).catch(() => null);

  try {
    const counts = await countDue(input.prisma, now);

    if (mode === 'delete') {
      const storage = input.storage ?? createStorage(input.env);
      const startedAt = Date.now();
      let deleted = 0;
      while (Date.now() - startedAt < RETENTION_TIME_BUDGET_MS) {
        const batch = await input.prisma.audit.findMany({
          where: expiredAuditWhere(now),
          select: { id: true },
          orderBy: { expiresAt: 'asc' },
          take: RETENTION_BATCH,
        });
        if (batch.length === 0) break;
        for (const { id } of batch) {
          try {
            await storage.deletePrefix(`audits/${id}/`);
          } catch (error) {
            log.warn({ err: error, auditId: id }, 'storage cleanup failed; deleting rows anyway');
          }
          await input.prisma.audit.delete({ where: { id } });
          deleted += 1;
        }
      }
      const orphanStores = await input.prisma.store.deleteMany({ where: ORPHAN_STORE_WHERE });
      const oldEvents = await input.prisma.authEvent.deleteMany({
        where: { createdAt: { lt: new Date(now.getTime() - AUTH_EVENT_RETENTION_DAYS * DAY_MS) } },
      });
      counts.deletedAudits = deleted;
      counts.orphanStores = orphanStores.count;
      counts.oldAuthEvents = oldEvents.count;
    }

    const finishedAt = clock().toISOString();
    await writeRetentionStatus(input.prisma, {
      mode,
      lastRunAt: finishedAt,
      ok: true,
      lastSuccessAt: finishedAt,
      counts,
    });
    log.info(
      counts,
      mode === 'delete' ? 'retention cleanup complete' : 'retention report (nothing deleted)',
    );
    return { ...counts, mode };
  } catch (error) {
    await writeRetentionStatus(input.prisma, {
      mode,
      lastRunAt: clock().toISOString(),
      ok: false,
      error: errorLabel(error),
      ...(previous?.lastSuccessAt ? { lastSuccessAt: previous.lastSuccessAt } : {}),
      ...(previous?.counts ? { counts: previous.counts } : {}),
    });
    throw error;
  }
}

/**
 * The BullMQ job scheduler (index.ts) only fires while a worker happens to be running at
 * 04:00 UTC. The on-demand worker (GitHub Actions, ADR-014) lives for seconds, and every start
 * re-registers the scheduler, which replaces the overdue run with tomorrow's, so the clean-up
 * never ran. On every start, queue a run when the last successful one is older than 20 hours.
 * The job id is per day, so concurrent or repeated starts queue it once.
 */
export async function scheduleRetentionCatchUp(input: {
  prisma: PrismaClient;
  queue: Pick<Queue, 'add'>;
  now?: Date;
}): Promise<{ queued: boolean; overdue: boolean }> {
  const now = input.now ?? new Date();
  const status = await readRetentionStatus(input.prisma);
  const overdue = isRetentionOverdue(status, now);
  if (overdue) {
    logger.warn(
      { lastSuccessAt: status?.lastSuccessAt ?? null, lastRunOk: status?.ok ?? null },
      'retention clean-up overdue',
    );
    Sentry.captureMessage('Retention clean-up overdue', 'warning');
  }
  if (!isRetentionDue(status, now)) return { queued: false, overdue };
  await input.queue.add(
    'retention_cleanup',
    { task: 'retention_cleanup' },
    {
      jobId: `retention-catchup-${now.toISOString().slice(0, 10)}`,
      removeOnComplete: 50,
      removeOnFail: 50,
    },
  );
  return { queued: true, overdue };
}

/** Remove stored files (screenshots, PDFs) of audits an admin deleted from the web app. */
export async function deleteAuditAssets(
  input: Omit<RunMaintenanceJobInput, 'task'> & { auditIds: string[] },
): Promise<{ cleaned: number }> {
  const log = logger.child({ job: 'delete_audit_assets' });
  const storage = input.storage ?? createStorage(input.env);
  let cleaned = 0;
  for (const id of input.auditIds) {
    try {
      await storage.deletePrefix(`audits/${id}/`);
      cleaned += 1;
    } catch (error) {
      log.warn({ err: error, auditId: id }, 'storage cleanup failed');
    }
  }
  log.info({ cleaned, requested: input.auditIds.length }, 'deleted audit files');
  return { cleaned };
}

export async function runMaintenanceJob(
  input: RunMaintenanceJobInput & { auditIds?: string[] },
): Promise<void> {
  switch (input.task) {
    case 'delete_audit_assets':
      await deleteAuditAssets({ ...input, auditIds: input.auditIds ?? [] });
      return;
    case 'retention_cleanup':
      await runRetentionCleanup(input);
      return;
    case 'sync_check_definitions': {
      const synced = await syncCheckDefinitions(
        input.prisma,
        ALL_CHECKS.map((c) => c.meta),
      );
      logger.info(synced, 'check definitions synced');
      return;
    }
  }
}
