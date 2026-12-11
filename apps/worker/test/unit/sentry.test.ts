import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event } from '@sentry/node';
import type { Env } from '../../src/env';
import { AuditRetryError } from '../../src/pipeline/errors';
import { MemoryAuditRepository, type AuditRecord } from '../../src/pipeline/repository';
import { runAudit } from '../../src/pipeline/run-audit';
import type { Storage } from '../../src/services/storage';
import {
  MAX_REDACT_CHARS,
  SENTRY_DATA_COLLECTION,
  auditFailureLevel,
  captureAuditIssue,
  initSentry,
  redactText,
  scrubWorkerEvent,
} from '../../src/sentry';

const sentry = vi.hoisted(() => ({ captureException: vi.fn(), init: vi.fn() }));
vi.mock('@sentry/node', () => ({ captureException: sentry.captureException, init: sentry.init }));

// The audits below fail on purpose: keep their error logs out of the test output.
vi.mock('../../src/logger', async () => {
  const { default: pino } = await import('pino');
  const logger = pino({ level: 'silent' });
  return { logger, auditLogger: () => logger };
});

beforeEach(() => {
  sentry.captureException.mockClear();
  sentry.init.mockClear();
});

describe('redactText', () => {
  it('replaces URLs (any scheme but file:) and email addresses', () => {
    expect(
      redactText(
        'GET https://shop.example/products/x?y=1 failed; redis://default:pw@cache:6379 down; owner@shop.example',
      ),
    ).toBe('GET [url] failed; [url] down; [email]');
    expect(redactText('at run (file:///home/runner/work/app/src/run.ts:10:5)')).toBe(
      'at run (file:///home/runner/work/app/src/run.ts:10:5)',
    );
  });

  it('removes the exact strings it is given', () => {
    expect(redactText('getaddrinfo ENOTFOUND shop-test.com', ['shop-test.com'])).toBe(
      'getaddrinfo ENOTFOUND [redacted]',
    );
  });

  it('stays fast on huge or hostile text, and never leaves half an email after cutting it', () => {
    const hostile = ['a'.repeat(50_000), 'a.'.repeat(25_000), `a@b.${'c.'.repeat(25_000)}`];
    const started = performance.now();
    for (const text of hostile) {
      expect(redactText(text).length).toBeLessThanOrEqual(MAX_REDACT_CHARS + ' [truncated]'.length);
    }
    // Unbounded patterns took seconds on each of these.
    expect(performance.now() - started).toBeLessThan(1_000);

    // The cut falls inside the address ("jane.doe@exa"), which then no longer looks like one.
    const out = redactText(`${'word '.repeat(1_636)}jane.doe@example.com wrote`);
    expect(out).not.toContain('jane');
    expect(out.endsWith('word [truncated]')).toBe(true);
  });
});

describe('scrubWorkerEvent', () => {
  it('drops request, user and breadcrumbs, and redacts messages, frames and contexts', () => {
    const event: Event = {
      request: { url: 'https://shop.example/', headers: { cookie: 'x' } },
      user: { email: 'owner@shop.example' },
      breadcrumbs: [{ category: 'http', data: { url: 'https://shop.example/cart.js' } }],
      exception: {
        values: [
          {
            type: 'Error',
            value: 'navigation to https://shop.example/ failed',
            stacktrace: {
              frames: [
                { filename: 'https://shop.example/theme.js', function: 'init' },
                { filename: '/app/apps/worker/src/run.ts', function: 'run' },
              ],
            },
          },
        ],
      },
      contexts: {
        node_system_error: { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: 'shop.example' },
        custom: { note: 'sent to owner@shop.example' },
      },
    };
    const out = scrubWorkerEvent(event);
    expect(out.request).toBeUndefined();
    expect(out.user).toBeUndefined();
    expect(out.breadcrumbs).toBeUndefined();
    expect(out.exception?.values?.[0]?.value).toBe('navigation to [url] failed');
    expect(out.exception?.values?.[0]?.stacktrace?.frames?.map((f) => f.filename)).toEqual([
      '[url]',
      '/app/apps/worker/src/run.ts',
    ]);
    expect(out.contexts?.node_system_error).toEqual({ code: 'ENOTFOUND', syscall: 'getaddrinfo' });
    expect(out.contexts?.custom).toEqual({ note: 'sent to [email]' });
    expect(JSON.stringify(out)).not.toContain('shop.example');
  });
});

describe('captureAuditIssue', () => {
  it('sends a redacted copy of the error tagged with auditId and stage', () => {
    const cause = new Error('connect to https://shop-test.com/cart.js refused');
    const error = new Error('email to owner@example.org about shop-test.com failed', { cause });
    captureAuditIssue(error, {
      auditId: 'audit_1',
      stage: 'notify',
      level: 'warning',
      redact: ['shop-test.com', 'owner@example.org', null],
    });

    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    const [sent, context] = sentry.captureException.mock.calls[0] as [Error, unknown];
    expect(sent).not.toBe(error);
    expect(sent.message).toBe('email to [redacted] about [redacted] failed');
    expect((sent.cause as Error).message).toBe('connect to [url] refused');
    expect(sent.stack).not.toContain('shop-test.com');
    expect(context).toEqual({
      level: 'warning',
      tags: { auditId: 'audit_1', stage: 'notify' },
    });
  });
});

describe('auditFailureLevel', () => {
  it('reports our failures and ignores merchant-side outcomes', () => {
    expect(auditFailureLevel('INTERNAL')).toBe('error');
    expect(auditFailureLevel('BROWSER_CRASH')).toBe('error');
    expect(auditFailureLevel('TIMEOUT')).toBe('warning');
    for (const code of [
      'INVALID_URL',
      'BLOCKED_IP',
      'PASSWORD_PROTECTED',
      'BOT_PROTECTED',
    ] as const)
      expect(auditFailureLevel(code)).toBeNull();
  });
});

describe('initSentry', () => {
  it('is a no-op without a DSN', () => {
    initSentry({ SENTRY_DSN: undefined, NODE_ENV: 'production' });
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('collects no personal data, no breadcrumbs and no traces', () => {
    initSentry({ SENTRY_DSN: 'https://public@sentry.invalid/1', NODE_ENV: 'production' });
    const options = sentry.init.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      dataCollection: SENTRY_DATA_COLLECTION,
      includeServerName: false,
      maxBreadcrumbs: 0,
    });
    expect(options).not.toHaveProperty('tracesSampleRate');
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
  });
});

describe('runAudit error reporting', () => {
  const env = {
    NEXT_PUBLIC_APP_URL: 'https://storelens.test',
    CRAWLER_USER_AGENT: 'StoreLensBot/1.0 (test)',
    ALLOW_PRIVATE_TARGETS: false,
  } as Env;
  const record = (storeUrl: string): AuditRecord => ({
    id: 'audit_1',
    storeId: 'store_1',
    storeUrl,
    storeDomain: new URL(storeUrl).hostname,
    status: 'queued',
    userId: null,
    notifyEmail: 'owner@example.org',
    shareToken: 'share_token_1',
  });
  const storage = {} as Storage;

  it('reports internal failures and a failed failure write, without store or email', async () => {
    class BrokenRepo extends MemoryAuditRepository {
      override async markFailed(): Promise<boolean> {
        throw new Error('database unavailable');
      }
    }
    const outcome = await runAudit({
      auditId: 'audit_1',
      jobId: 'job_1',
      env,
      repo: new BrokenRepo(record('https://shop-test.com')),
      storage,
      // An unexpected error (a bug, not a DNS answer) whose message names the store and email.
      dnsLookup: async () =>
        ({
          get length(): number {
            throw new Error('lookup for https://shop-test.com (owner@example.org) broke');
          },
        }) as unknown as string[],
    });

    expect(outcome).toEqual({ status: 'failed', errorCode: 'INTERNAL' });
    expect(sentry.captureException).toHaveBeenCalledTimes(2);
    const calls = sentry.captureException.mock.calls as Array<[Error, unknown]>;
    const [failure, failureContext] = calls[0] ?? [];
    const [markFailed, markFailedContext] = calls[1] ?? [];
    expect(failure?.message).toBe('lookup for [redacted] ([redacted]) broke');
    expect(failureContext).toEqual({
      level: 'error',
      tags: { auditId: 'audit_1', stage: 'validate_url', code: 'INTERNAL' },
    });
    expect(markFailed?.message).toBe('database unavailable');
    expect(markFailedContext).toEqual({
      level: 'error',
      tags: { auditId: 'audit_1', stage: 'mark_failed' },
    });
  });

  it('reports a failed claim without store or email and leaves the audit in line', async () => {
    class BrokenRepo extends MemoryAuditRepository {
      override async claim(): Promise<never> {
        throw new Error('write for https://shop-test.com (owner@example.org) failed');
      }
    }
    const repo = new BrokenRepo(record('https://shop-test.com'));
    // Thrown to BullMQ so the job is retried: the audit was never taken out of the queue.
    await expect(
      runAudit({ auditId: 'audit_1', jobId: 'job_1', env, repo, storage, canRetry: true }),
    ).rejects.toBeInstanceOf(AuditRetryError);
    expect(repo.failure).toBeNull();
    expect(repo.status).toBe('queued');
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    const [error, context] =
      (sentry.captureException.mock.calls as Array<[Error, unknown]>)[0] ?? [];
    expect(error?.message).toBe('write for [redacted] ([redacted]) failed');
    expect(context).toEqual({
      level: 'error',
      tags: { auditId: 'audit_1', stage: 'claim', code: 'INTERNAL' },
    });
  });

  it('tags the pipeline step that was running', async () => {
    const outcome = await runAudit({
      auditId: 'audit_1',
      jobId: 'job_1',
      env,
      repo: new MemoryAuditRepository(record('https://shop-test.com')),
      storage,
      // A broken resolver (a bug, not a DNS answer) fails the validate_url step unexpectedly.
      dnsLookup: async () => undefined as unknown as string[],
    });
    expect(outcome).toEqual({ status: 'failed', errorCode: 'INTERNAL' });
    expect(sentry.captureException).toHaveBeenCalledWith(expect.any(Error), {
      level: 'error',
      tags: { auditId: 'audit_1', stage: 'validate_url', code: 'INTERNAL' },
    });
  });

  it('does not report merchant-side failures', async () => {
    const repo = new MemoryAuditRepository(record('http://127.0.0.1'));
    const outcome = await runAudit({ auditId: 'audit_1', jobId: 'job_1', env, repo, storage });
    expect(outcome).toEqual({ status: 'failed', errorCode: 'BLOCKED_IP' });
    expect(repo.failure?.code).toBe('BLOCKED_IP');
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('leaves no job timer behind when the audit fails before it starts', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      class BrokenRepo extends MemoryAuditRepository {
        override async claim(): Promise<never> {
          throw new Error('database unavailable');
        }
      }
      await expect(
        runAudit({
          auditId: 'audit_1',
          jobId: 'job_1',
          env,
          repo: new BrokenRepo(record('https://shop-test.com')),
          storage,
        }),
      ).rejects.toBeInstanceOf(AuditRetryError);
      // The 4-minute job timer used to stay armed with nothing handling its rejection, which
      // crashed the worker (unhandled rejection) while it ran later jobs. The heartbeat timer
      // must not outlive the run either (it would keep a dead run looking alive).
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops the heartbeat when an audit fails', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const repo = new MemoryAuditRepository(record('http://127.0.0.1'));
      const outcome = await runAudit({ auditId: 'audit_1', jobId: 'job_1', env, repo, storage });
      expect(outcome).toEqual({ status: 'failed', errorCode: 'BLOCKED_IP' });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
