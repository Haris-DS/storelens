import type { PrismaClient } from '@storelens/db';
import type { MaintenanceJobData } from '@storelens/shared';
import type { Env } from '../env.js';

export interface RunMaintenanceJobInput {
  task: MaintenanceJobData['task'];
  prisma: PrismaClient;
  env: Env;
}

/** Maintenance tasks (retention cleanup, check-definition sync) — implemented in step 13. */
export async function runMaintenanceJob(_input: RunMaintenanceJobInput): Promise<void> {
  throw new Error('runMaintenanceJob is not implemented yet');
}
