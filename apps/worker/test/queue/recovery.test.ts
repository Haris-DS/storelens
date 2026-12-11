import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Queue, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '@storelens/checks';
import { startFixtureStore, type FixtureStore } from '@storelens/checks/testing';
import { createPrismaClient, syncCheckDefinitions, type PrismaClient } from '@storelens/db';
import {
  AUDIT_QUEUE,
  AuditJobDataSchema,
  QUEUE_NAMES,
  auditJobId,
  type AuditJobData,
} from '@storelens/shared';
import { reconcileAudits } from '../../src/jobs/reconcile';
import { AuditRetryError } from '../../src/pipeline/errors';
import { PrismaAuditRepository } from '../../src/pipeline/repository';
import { jobCanRetry, runAudit, runAuditJob } from '../../src/pipeline/run-audit';
import {
  createQueues,
  createRedisConnection,
  DEFAULT_AUDIT_JOB_OPTIONS,
  type Queues,
} from '../../src/queues';
import { queueTestEnv } from './env';

/**
 * Audit queue recovery (ADR-016) against a real Postgres and Redis and the real pipeline (the
 * local fixture store, mock AI): an audit survives its worker being killed mid-run, Redis losing
 * its jobs, and a transient failure — each completes with no manual re-run and one result set.
 *
 * Runs only when TEST_DATABASE_URL and TEST_REDIS_URL point at throwaway services (CI provides
 * both). Every queue key lives under a random prefix that is removed afterwards, and the
 * reconciler is limited to this file's store (the test database is shared with other tests).
 */
const dbUrl = process.env.TEST_DATABASE_URL;
const redisUrl = process.env.TEST_REDIS_URL;

const PIPELINE_TIMEOUT_MS = 240_000;

describe.skipIf(!dbUrl || !redisUrl)('audit queue recovery (Postgres + Redis)', () => {
  const prefix = `storelens-test-${randomUUID()}`;
  const host = `recovery-${randomUUID().slice(0, 8)}.fixture-store.com`;
  let prisma: PrismaClient;
  let connection: Redis;
  let queue: Queue<AuditJobData>;
  /** What runAuditJob is handed in production (it does not enqueue anything itself). */
  let queues: Queues;
  let fixture: FixtureStore;
  let dir: string;
  let storeId: string;
  let child: ChildProcess | undefined;

  beforeAll(async () => {
    prisma = createPrismaClient({ connectionString: dbUrl ?? '', maxConnections: 6 });
    await syncCheckDefinitions(
      prisma,
      ALL_CHECKS.map((c) => c.meta),
    );
    connection = createRedisConnection(redisUrl ?? '');
    // Production job options, with a short backoff so the retry test does not wait 5 s.
    queue = new Queue<AuditJobData>(QUEUE_NAMES.audit, {
      connection,
      prefix,
      defaultJobOptions: { ...DEFAULT_AUDIT_JOB_OPTIONS, backoff: { type: 'fixed', delay: 200 } },
    });
    queues = createQueues(connection);
    fixture = await startFixtureStore({ cartDrawer: true });
    dir = await mkdtemp(path.join(os.tmpdir(), 'storelens-recovery-'));
    const store = await prisma.store.create({
      data: { url: `http://${host}:${fixture.port}`, domain: host },
    });
    storeId = store.id;
  });

  afterAll(async () => {
    child?.kill('SIGKILL');
    await queue?.obliterate({ force: true }).catch(() => undefined);
    await queue?.close();
    await queues?.close();
    await connection?.quit();
    if (storeId) {
      await prisma.audit.deleteMany({ where: { storeId } });
      await prisma.store.delete({ where: { id: storeId } }).catch(() => undefined);
    }
    await prisma?.$disconnect();
    await fixture?.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  const env = () => queueTestEnv(dir, `${host}=127.0.0.1`);

  async function newAudit(data: {
    ageMs?: number;
    status?: 'queued' | 'crawling' | 'done';
    attempts?: number;
    lastHeartbeatAt?: Date;
  }) {
    return prisma.audit.create({
      data: {
        storeId,
        shareToken: `tok-${randomUUID()}`,
        createdAt: new Date(Date.now() - (data.ageMs ?? 0)),
        status: data.status ?? 'queued',
        attempts: data.attempts ?? 0,
        lastHeartbeatAt: data.lastHeartbeatAt ?? null,
      },
    });
  }

  /** A worker like production's (runAuditJob), on this test's queue. */
  function startWorker(
    processor: (job: Job<AuditJobData>) => Promise<unknown> = async (job) =>
      runAuditJob({
        auditId: AuditJobDataSchema.parse(job.data).auditId,
        job,
        prisma,
        env: env(),
        queues,
      }),
    concurrency = 1,
  ): Worker<AuditJobData> {
    return new Worker<AuditJobData>(QUEUE_NAMES.audit, processor, {
      connection: createRedisConnection(redisUrl ?? ''),
      prefix,
      concurrency,
      lockDuration: 60_000,
      // Notice a dead worker's job within a second or two (production: every 30 s).
      stalledInterval: 1_000,
    });
  }

  async function waitFor(check: () => Promise<boolean>, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!(await check())) {
      if (Date.now() > deadline) throw new Error('timed out waiting');
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  const statusOf = async (id: string) =>
    (await prisma.audit.findUniqueOrThrow({ where: { id } })).status;

  /** The audit finished with exactly one result set. */
  async function expectOneResult(id: string, runs: number) {
    const audit = await prisma.audit.findUniqueOrThrow({
      where: { id },
      include: { findings: true, pages: true },
    });
    expect(audit.status).toBe('done');
    expect(audit.attempts).toBe(runs);
    expect(audit.progress).toBe(100);
    expect(audit.pages.length).toBeGreaterThan(0);
    expect(audit.findings.length).toBeGreaterThan(0);
    expect(new Set(audit.findings.map((f) => f.checkId)).size).toBe(audit.findings.length);
  }

  it(
    'finishes an audit whose worker was killed mid-run',
    async () => {
      const audit = await newAudit({});
      await queue.add('audit', { auditId: audit.id }, { jobId: auditJobId(audit.id) });

      // A worker claims the audit, then its process dies (SIGKILL: no clean-up of any kind).
      child = spawn(
        process.execPath,
        ['--import', 'tsx', path.join(import.meta.dirname, 'killed-worker.ts')],
        {
          cwd: path.join(import.meta.dirname, '../..'),
          env: {
            ...process.env,
            TEST_DATABASE_URL: dbUrl,
            TEST_REDIS_URL: redisUrl,
            QUEUE_PREFIX: prefix,
            STORAGE_DIR: dir,
          },
          stdio: ['ignore', 'ignore', 'inherit'],
        },
      );
      await waitFor(async () => (await statusOf(audit.id)) === 'crawling', 60_000);
      child.kill('SIGKILL');
      await new Promise((resolve) => child?.once('exit', resolve));
      child = undefined;
      expect(await queue.getJobState(auditJobId(audit.id))).toBe('active');

      // The next worker run picks it up: BullMQ notices the dead lock, the audit runs again.
      const worker = startWorker();
      try {
        await waitFor(async () => (await statusOf(audit.id)) === 'done', PIPELINE_TIMEOUT_MS);
      } finally {
        await worker.close();
      }
      await expectOneResult(audit.id, 2);
    },
    PIPELINE_TIMEOUT_MS + 60_000,
  );

  it(
    're-creates lost jobs from Postgres and finishes them with no manual re-run',
    async () => {
      const waiting = await newAudit({ ageMs: 2 * 60_000 });
      const interrupted = await newAudit({
        ageMs: 6 * 60_000,
        status: 'crawling',
        attempts: 1,
        lastHeartbeatAt: new Date(Date.now() - 5 * 60_000),
      });
      const justCreated = await newAudit({ ageMs: 5_000 });
      const finished = await newAudit({ ageMs: 3 * 60_000, status: 'done' });
      const tooOld = await newAudit({ ageMs: AUDIT_QUEUE.expireAfterMs + 60_000 });
      for (const a of [waiting, interrupted, justCreated]) {
        await queue.add('audit', { auditId: a.id }, { jobId: auditJobId(a.id) });
      }

      // Redis loses every job (flushed, evicted or replaced).
      await queue.obliterate({ force: true });
      expect(await queue.getJobState(auditJobId(waiting.id))).toBe('unknown');

      const result = await reconcileAudits({ prisma, queue, storeIds: [storeId] });
      expect(result).toEqual({
        checked: 2,
        requeued: 2,
        restarted: 1,
        gaveUp: 0,
        expired: 1,
        deferred: 0,
      });
      expect(await queue.getJobState(auditJobId(waiting.id))).toBe('waiting');
      expect(await queue.getJobState(auditJobId(interrupted.id))).toBe('waiting');
      // Still being enqueued by its request: left alone until the grace period is over.
      expect(await queue.getJobState(auditJobId(justCreated.id))).toBe('unknown');
      expect(await queue.getJobState(auditJobId(finished.id))).toBe('unknown');
      expect(await prisma.audit.findUniqueOrThrow({ where: { id: tooOld.id } })).toMatchObject({
        status: 'failed',
        errorCode: 'STALLED',
      });
      expect(await prisma.audit.findUniqueOrThrow({ where: { id: interrupted.id } })).toMatchObject(
        { status: 'queued', progress: 0, lastHeartbeatAt: null },
      );

      // A second pass is a no-op; after the grace period the new audit gets its job back too.
      expect(await reconcileAudits({ prisma, queue, storeIds: [storeId] })).toMatchObject({
        requeued: 0,
      });
      const later = Date.now() + AUDIT_QUEUE.reconcileGraceMs;
      expect(
        await reconcileAudits({ prisma, queue, storeIds: [storeId], now: later }),
      ).toMatchObject({ requeued: 1, restarted: 0 });
      expect(await queue.getJobState(auditJobId(justCreated.id))).toBe('waiting');

      // The next worker run finishes all three.
      const worker = startWorker(undefined, 3);
      try {
        await waitFor(async () => {
          const statuses = await Promise.all(
            [waiting, interrupted, justCreated].map((a) => statusOf(a.id)),
          );
          return statuses.every((s) => s === 'done');
        }, PIPELINE_TIMEOUT_MS);
      } finally {
        await worker.close();
      }
      await expectOneResult(waiting.id, 1);
      await expectOneResult(interrupted.id, 2);
      await expectOneResult(justCreated.id, 1);
      expect(await statusOf(finished.id)).toBe('done');
    },
    PIPELINE_TIMEOUT_MS + 60_000,
  );

  it('waits before re-creating the job of an audit that failed before it started', async () => {
    const audit = await newAudit({ ageMs: 2 * 60_000 });
    const jobId = auditJobId(audit.id);
    await queue.add('audit', { auditId: audit.id }, { jobId });
    // Every attempt fails before the claim (say, storage is misconfigured): no run is used up.
    const worker = startWorker(async () => {
      throw new Error('storage misconfigured');
    });
    try {
      await waitFor(async () => (await queue.getJobState(jobId)) === 'failed', 30_000);
    } finally {
      await worker.close();
    }
    expect(await prisma.audit.findUniqueOrThrow({ where: { id: audit.id } })).toMatchObject({
      status: 'queued',
      attempts: 0,
    });

    // Right after the failure the job is left alone, so a lasting fault does not loop.
    expect(await reconcileAudits({ prisma, queue, storeIds: [storeId] })).toMatchObject({
      requeued: 0,
      deferred: 1,
    });
    expect(await queue.getJobState(jobId)).toBe('failed');

    // After the pause it gets one more chance.
    const later = Date.now() + AUDIT_QUEUE.failedJobRetryAfterMs;
    expect(await reconcileAudits({ prisma, queue, storeIds: [storeId], now: later })).toMatchObject(
      { requeued: 1, deferred: 0 },
    );
    expect(await queue.getJobState(jobId)).toBe('waiting');
    await queue.remove(jobId);
    await prisma.audit.update({ where: { id: audit.id }, data: { status: 'failed' } });
  });

  it(
    'retries a transient failure once and saves one result',
    async () => {
      const audit = await newAudit({});
      await queue.add('audit', { auditId: audit.id }, { jobId: auditJobId(audit.id) });

      // The first DNS lookup hits a bug (an INTERNAL error), later ones answer.
      let lookups = 0;
      const lookup = async (): Promise<string[]> =>
        lookups++ === 0 ? (undefined as unknown as string[]) : ['127.0.0.1'];
      const retried: unknown[] = [];
      const worker = startWorker(async (job) =>
        runAudit({
          auditId: AuditJobDataSchema.parse(job.data).auditId,
          jobId: job.id,
          env: env(),
          repo: new PrismaAuditRepository(prisma),
          prisma,
          dnsLookup: lookup,
          canRetry: jobCanRetry(job),
        }),
      );
      worker.on('failed', (_job, error) => retried.push(error));
      try {
        await waitFor(async () => (await statusOf(audit.id)) === 'done', PIPELINE_TIMEOUT_MS);
      } finally {
        await worker.close();
      }
      expect(retried).toHaveLength(1);
      expect(retried[0]).toBeInstanceOf(AuditRetryError);
      expect(await queue.getJobState(auditJobId(audit.id))).toBe('completed');
      await expectOneResult(audit.id, 2);
    },
    PIPELINE_TIMEOUT_MS + 60_000,
  );
});
