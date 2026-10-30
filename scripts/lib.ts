import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { createPrismaClient, type PrismaClient } from '@storelens/db';
import { QUEUE_NAMES, type AuditJobData } from '@storelens/shared';

loadEnv({ path: path.resolve(import.meta.dirname, '../.env'), quiet: true });

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is required (set it in .env)`);
  return v;
}

export function prisma(): PrismaClient {
  return createPrismaClient({ connectionString: requireEnv('DATABASE_URL'), maxConnections: 3 });
}

export function auditQueue(): { queue: Queue<AuditJobData>; close(): Promise<void> } {
  const connection = new IORedis(requireEnv('REDIS_URL'), { maxRetriesPerRequest: 3 });
  const queue = new Queue<AuditJobData>(QUEUE_NAMES.audit, { connection });
  return {
    queue,
    async close() {
      await queue.close();
      await connection.quit();
    },
  };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
