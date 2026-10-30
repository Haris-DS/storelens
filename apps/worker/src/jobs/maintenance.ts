import { ALL_CHECKS } from '@storelens/checks';
import { syncCheckDefinitions, type PrismaClient } from '@storelens/db';
import type { MaintenanceJobData } from '@storelens/shared';
import type { Env } from '../env.js';
import { logger } from '../logger.js';
import { createStorage, type Storage } from '../services/storage.js';

export interface RunMaintenanceJobInput {
  task: MaintenanceJobData['task'];
  prisma: PrismaClient;
  env: Env;
  storage?: Storage;
  now?: () => Date;
}

/**
 * Retention (PRD §8): anonymous audits carry `expiresAt` (30 days). Expired audits have their
 * storage objects removed, then the rows are deleted (pages, findings and LLM calls cascade).
 */
export async function runRetentionCleanup(
  input: Omit<RunMaintenanceJobInput, 'task'>,
): Promise<{ deleted: number }> {
  const log = logger.child({ job: 'retention_cleanup' });
  const storage = input.storage ?? createStorage(input.env);
  const now = input.now?.() ?? new Date();
  const expired = await input.prisma.audit.findMany({
    where: { expiresAt: { lt: now }, userId: null },
    select: { id: true },
    take: 500,
  });
  let deleted = 0;
  for (const { id } of expired) {
    try {
      await storage.deletePrefix(`audits/${id}/`);
    } catch (error) {
      log.warn({ err: error, auditId: id }, 'storage cleanup failed; deleting rows anyway');
    }
    await input.prisma.audit.delete({ where: { id } });
    deleted += 1;
  }
  // Stores that no longer have audits and never belonged to an organization are not needed.
  const orphanStores = await input.prisma.store.deleteMany({
    where: { orgId: null, audits: { none: {} } },
  });
  log.info({ deleted, orphanStores: orphanStores.count }, 'retention cleanup complete');
  return { deleted };
}

export async function runMaintenanceJob(input: RunMaintenanceJobInput): Promise<void> {
  switch (input.task) {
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
