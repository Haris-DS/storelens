import type { PrismaClient } from '@storelens/db';
import type { Env } from '../env.js';

export interface RunPdfJobInput {
  auditId: string;
  prisma: PrismaClient;
  env: Env;
}

/** PDF rendering job — implemented with the report print layout (step 13). */
export async function runPdfJob(_input: RunPdfJobInput): Promise<void> {
  throw new Error('runPdfJob is not implemented yet');
}
