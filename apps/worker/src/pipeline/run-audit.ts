import type { Job } from 'bullmq';
import type { PrismaClient } from '@storelens/db';
import type { AuditJobData } from '@storelens/shared';
import type { Env } from '../env.js';
import type { Queues } from '../queues.js';

export interface RunAuditJobInput {
  auditId: string;
  job: Job<AuditJobData>;
  prisma: PrismaClient;
  env: Env;
  queues: Queues;
}

/**
 * Audit job entry point. The orchestrator (steps 1–10) is wired in the next commits; this
 * placeholder exists so the worker bootstrap typechecks and the queue contract is fixed.
 */
export async function runAuditJob(_input: RunAuditJobInput): Promise<void> {
  throw new Error('runAuditJob is not implemented yet');
}
