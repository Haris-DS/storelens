import { ALL_CHECKS } from '@storelens/checks';
import { syncCheckDefinitions, type PrismaClient } from '@storelens/db';
import type { MaintenanceJobData } from '@storelens/shared';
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
  // Sign-up / sign-in activity is kept for 180 days.
  const oldEvents = await input.prisma.authEvent.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - 180 * 86_400_000) } },
  });
  log.info(
    { deleted, orphanStores: orphanStores.count, authEvents: oldEvents.count },
    'retention cleanup complete',
  );
  return { deleted };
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
