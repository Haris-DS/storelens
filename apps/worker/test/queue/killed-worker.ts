/**
 * Child process for recovery.test.ts: a worker that claims an audit and then hangs (its DNS
 * lookup never answers), so the test can SIGKILL it mid-run like a runner that died. Nothing it
 * holds is released: its BullMQ lock simply expires and its heartbeat stops.
 */
import { Worker } from 'bullmq';
import { createPrismaClient } from '@storelens/db';
import { AuditJobDataSchema, QUEUE_NAMES, type AuditJobData } from '@storelens/shared';
import { PrismaAuditRepository } from '../../src/pipeline/repository';
import { jobCanRetry, runAudit } from '../../src/pipeline/run-audit';
import { createRedisConnection } from '../../src/queues';
import { queueTestEnv } from './env';

const { TEST_DATABASE_URL, TEST_REDIS_URL, QUEUE_PREFIX, STORAGE_DIR } = process.env;
if (!TEST_DATABASE_URL || !TEST_REDIS_URL || !QUEUE_PREFIX || !STORAGE_DIR) {
  throw new Error('killed-worker: TEST_DATABASE_URL, TEST_REDIS_URL, QUEUE_PREFIX, STORAGE_DIR');
}

const prisma = createPrismaClient({ connectionString: TEST_DATABASE_URL, maxConnections: 2 });
const env = queueTestEnv(STORAGE_DIR, '');
const worker = new Worker<AuditJobData>(
  QUEUE_NAMES.audit,
  async (job) => {
    const { auditId } = AuditJobDataSchema.parse(job.data);
    await runAudit({
      auditId,
      jobId: job.id,
      env,
      repo: new PrismaAuditRepository(prisma),
      prisma,
      dnsLookup: () => new Promise<string[]>(() => undefined),
      canRetry: jobCanRetry(job),
    });
  },
  { connection: createRedisConnection(TEST_REDIS_URL), prefix: QUEUE_PREFIX, lockDuration: 2_000 },
);
worker.on('error', (error) => process.stderr.write(`killed-worker: ${String(error)}\n`));
