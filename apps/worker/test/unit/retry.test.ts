import { describe, expect, it, vi } from 'vitest';
import { AUDIT_QUEUE, CRAWL_BUDGET } from '@storelens/shared';
import type { Env } from '../../src/env';
import { AuditRetryError } from '../../src/pipeline/errors';
import { MemoryAuditRepository, type AuditRecord } from '../../src/pipeline/repository';
import { jobCanRetry, runAudit } from '../../src/pipeline/run-audit';
import type { Storage } from '../../src/services/storage';

// The audits below fail on purpose: keep their error logs out of the test output.
vi.mock('../../src/logger', async () => {
  const { default: pino } = await import('pino');
  const logger = pino({ level: 'silent' });
  return { logger, auditLogger: () => logger };
});

const env = {
  NEXT_PUBLIC_APP_URL: 'https://storelens.test',
  CRAWLER_USER_AGENT: 'StoreLensBot/1.0 (test)',
  ALLOW_PRIVATE_TARGETS: false,
} as Env;
const storage = {} as Storage;
const record: AuditRecord = {
  id: 'audit_r',
  storeId: 'store_r',
  storeUrl: 'https://shop-test.com',
  storeDomain: 'shop-test.com',
  status: 'queued',
  userId: null,
  notifyEmail: null,
  shareToken: 'share_r',
};
/** A broken resolver (a bug, not a DNS answer): an INTERNAL failure in validate_url. */
const brokenLookup = async () => undefined as unknown as string[];

function run(repo: MemoryAuditRepository, canRetry: boolean) {
  return runAudit({
    auditId: record.id,
    jobId: 'audit-audit_r',
    env,
    repo,
    storage,
    dnsLookup: brokenLookup,
    canRetry,
  });
}

describe('transient failures (ADR-016)', () => {
  it('puts the audit back in line once, then fails it on the last attempt', async () => {
    const repo = new MemoryAuditRepository(record);

    // First attempt: BullMQ has another one, so the audit is not failed.
    await expect(run(repo, true)).rejects.toBeInstanceOf(AuditRetryError);
    expect(repo.failure).toBeNull();
    expect(repo.status).toBe('queued');
    expect(repo.requeued).toEqual([{ auditId: record.id, run: 1, llmCostCents: 0 }]);

    // Second (last) attempt: failed with the real code.
    const outcome = await run(repo, false);
    expect(outcome).toEqual({ status: 'failed', errorCode: 'INTERNAL' });
    expect(repo.runs).toBe(2);
    expect(repo.failure).toMatchObject({ run: 2, code: 'INTERNAL' });
  });

  it('never retries past the run limit, whatever BullMQ has left', async () => {
    const repo = new MemoryAuditRepository(record);
    for (let i = 1; i < AUDIT_QUEUE.maxRuns; i++) {
      await expect(run(repo, true)).rejects.toBeInstanceOf(AuditRetryError);
    }
    const outcome = await run(repo, true);
    expect(outcome).toEqual({ status: 'failed', errorCode: 'INTERNAL' });
    expect(repo.runs).toBe(AUDIT_QUEUE.maxRuns);
    expect(await repo.claim(record.id)).toEqual({ ok: false, reason: 'finished' });
  });

  it('does not retry merchant-side failures', async () => {
    const repo = new MemoryAuditRepository({ ...record, storeUrl: 'http://127.0.0.1' });
    const outcome = await runAudit({
      auditId: record.id,
      jobId: 'j',
      env,
      repo,
      storage,
      canRetry: true,
    });
    expect(outcome).toEqual({ status: 'failed', errorCode: 'BLOCKED_IP' });
    expect(repo.requeued).toHaveLength(0);
  });

  it('ends a timed-out run: once back in line, it writes nothing and starts no other step', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const repo = new MemoryAuditRepository(record);
      const writes = vi.spyOn(repo, 'updateProgress');
      const persist = vi.spyOn(repo, 'persistResults');
      // DNS answers only after the 4-minute job timer has fired.
      let answer: (addresses: string[]) => void = () => undefined;
      const slowLookup = () =>
        new Promise<string[]>((resolve) => {
          answer = resolve;
        });
      const attempt = expect(
        runAudit({
          auditId: record.id,
          jobId: 'audit-audit_r',
          env,
          repo,
          storage,
          dnsLookup: slowLookup,
          canRetry: true,
        }),
      ).rejects.toMatchObject({ name: 'AuditRetryError', code: 'TIMEOUT' });
      await vi.advanceTimersByTimeAsync(CRAWL_BUDGET.jobTimeoutMs);
      await attempt;
      expect(repo.status).toBe('queued');
      expect(repo.requeued).toHaveLength(1);
      const writesBefore = writes.mock.calls.length;

      // Promise.race does not cancel the pipeline: it carries on and must stop at its next step.
      answer(['93.184.216.34']);
      await new Promise((resolve) => setImmediate(resolve));
      expect(writes.mock.calls.length).toBe(writesBefore);
      expect(persist).not.toHaveBeenCalled();
      expect(repo.status).toBe('queued');
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails an audit whose runs were all used up by dead workers, without starting it', async () => {
    const repo = new MemoryAuditRepository(record);
    repo.runs = AUDIT_QUEUE.maxRuns;
    const outcome = await run(repo, true);
    expect(outcome).toEqual({ status: 'failed', errorCode: 'INTERNAL' });
    expect(repo.abandoned).toMatchObject({ code: 'INTERNAL' });
    expect(repo.progress).toHaveLength(0);
  });
});

describe('jobCanRetry', () => {
  it('is true while BullMQ has attempts left', () => {
    expect(jobCanRetry({ attemptsMade: 0, opts: { attempts: 2 } })).toBe(true);
    expect(jobCanRetry({ attemptsMade: 1, opts: { attempts: 2 } })).toBe(false);
    expect(jobCanRetry({ attemptsMade: 0, opts: {} })).toBe(false);
  });
});
