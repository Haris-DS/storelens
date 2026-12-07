import type * as NextServer from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const sentry = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  flush: vi.fn(async () => true),
}));
vi.mock('@sentry/nextjs', () => ({
  captureMessage: sentry.captureMessage,
  flush: sentry.flush,
  captureException: vi.fn(),
  getIsolationScope: () => ({ getScopeData: () => ({ sdkProcessingMetadata: {} }) }),
}));

const store = vi.hoisted(() => ({
  value: undefined as unknown,
  failReads: false,
  findUnique: vi.fn(),
  upsert: vi.fn(),
}));
store.findUnique.mockImplementation(async ({ where }: { where: { key: string } }) => {
  if (store.failReads) throw new Error('db down');
  return store.value === undefined ? null : { key: where.key, value: store.value };
});
store.upsert.mockImplementation(async ({ update }: { update: { value: unknown } }) => {
  store.value = update.value;
});
vi.mock('@/lib/db', () => ({
  db: () => ({ platformSetting: { findUnique: store.findUnique, upsert: store.upsert } }),
}));

// Dummy, non-secret test values: the dispatch code must never copy the token anywhere.
const TEST_TOKEN = 'test-dispatch-token-not-a-real-secret';
vi.mock('@/lib/env', () => ({
  env: () => ({
    WORKER_WAKE_URL: undefined,
    WORKER_DISPATCH_REPO: 'acme/storelens',
    WORKER_DISPATCH_TOKEN: 'test-dispatch-token-not-a-real-secret',
  }),
}));

const afterTasks = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  after: (task: () => Promise<unknown>) => void afterTasks.push(task),
}));

const {
  WORKER_DISPATCH_SETTING,
  dispatchErrorCode,
  nextDispatchStatus,
  readDispatchStatus,
  recordDispatchOutcome,
} = await import('@/lib/worker-dispatch');
const { wakeWorker } = await import('@/lib/queue');

const T1 = new Date('2026-12-01T10:00:00.000Z');
const T2 = new Date('2026-12-01T10:05:00.000Z');

beforeEach(() => {
  store.value = undefined;
  store.failReads = false;
  store.findUnique.mockClear();
  store.upsert.mockClear();
  sentry.captureMessage.mockClear();
  sentry.flush.mockClear();
  afterTasks.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function runAfterTasks() {
  for (const task of afterTasks.splice(0)) await task();
}

describe('nextDispatchStatus', () => {
  it('counts consecutive failures and resets them on success, keeping the last failure', () => {
    const failed = nextDispatchStatus(null, { ok: false, code: 'HTTP_401' }, T1);
    expect(failed).toEqual({
      lastSuccessAt: null,
      lastFailureAt: T1.toISOString(),
      lastErrorCode: 'HTTP_401',
      consecutiveFailures: 1,
    });
    const again = nextDispatchStatus(failed, { ok: false, code: 'TimeoutError' }, T2);
    expect(again.consecutiveFailures).toBe(2);
    expect(again.lastErrorCode).toBe('TimeoutError');
    expect(nextDispatchStatus(again, { ok: true }, T2)).toEqual({
      lastSuccessAt: T2.toISOString(),
      lastFailureAt: T2.toISOString(),
      lastErrorCode: 'TimeoutError',
      consecutiveFailures: 0,
    });
  });
});

describe('dispatchErrorCode', () => {
  it('keeps the error class or network code, never the message', () => {
    const network = new TypeError('fetch failed', {
      cause: Object.assign(new Error('getaddrinfo ENOTFOUND api.github.com'), {
        code: 'ENOTFOUND',
      }),
    });
    expect(dispatchErrorCode(network)).toBe('ENOTFOUND');
    expect(dispatchErrorCode(new DOMException('aborted due to timeout', 'TimeoutError'))).toBe(
      'TimeoutError',
    );
    expect(dispatchErrorCode(new Error(`bad token ${TEST_TOKEN}`))).toBe('Error');
    expect(dispatchErrorCode('nope')).toBe('UNKNOWN');
  });
});

describe('recordDispatchOutcome / readDispatchStatus', () => {
  it('persists failures, reports them to Sentry and reads them back', async () => {
    await recordDispatchOutcome({ ok: false, code: 'HTTP_403' }, T1);
    expect(store.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: WORKER_DISPATCH_SETTING } }),
    );
    expect(sentry.captureMessage).toHaveBeenCalledWith('Worker dispatch failed', {
      level: 'error',
      tags: { area: 'worker-dispatch', code: 'HTTP_403' },
      fingerprint: ['worker-dispatch-failed', 'HTTP_403'],
    });
    expect(sentry.flush).toHaveBeenCalled();
    await recordDispatchOutcome({ ok: false, code: 'HTTP_403' }, T2);
    expect(await readDispatchStatus()).toEqual({
      lastSuccessAt: null,
      lastFailureAt: T2.toISOString(),
      lastErrorCode: 'HTTP_403',
      consecutiveFailures: 2,
    });
  });

  it('records successes without alerting', async () => {
    await recordDispatchOutcome({ ok: true }, T1);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    expect((await readDispatchStatus())?.lastSuccessAt).toBe(T1.toISOString());
  });

  it('never throws when the database is unavailable', async () => {
    store.failReads = true;
    await expect(recordDispatchOutcome({ ok: false, code: 'HTTP_500' }, T1)).resolves.toBe(
      undefined,
    );
    expect(await readDispatchStatus()).toBeNull();
  });

  it('ignores malformed stored values', async () => {
    store.value = 'not an object';
    expect(await readDispatchStatus()).toBeNull();
    store.value = { consecutiveFailures: 'many', lastErrorCode: 42 };
    expect(await readDispatchStatus()).toEqual({
      lastSuccessAt: null,
      lastFailureAt: null,
      lastErrorCode: null,
      consecutiveFailures: 0,
    });
  });
});

describe('wakeWorker', () => {
  it('records a failed dispatch after the response, without the token', async () => {
    const fetchMock = vi.fn(
      async () => new Response('{"message":"Bad credentials"}', { status: 401 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await wakeWorker();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.upsert).not.toHaveBeenCalled(); // nothing written on the request path
    await runAfterTasks();

    expect(store.value).toMatchObject({ lastErrorCode: 'HTTP_401', consecutiveFailures: 1 });
    const written = JSON.stringify([store.upsert.mock.calls, sentry.captureMessage.mock.calls]);
    expect(written).not.toContain(TEST_TOKEN);
    expect(written).not.toContain('Bad credentials');
  });

  it('records network errors by code and successes as recovery', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed', {
          cause: Object.assign(new Error('connect ECONNRESET'), { code: 'ECONNRESET' }),
        });
      }),
    );
    await expect(wakeWorker()).resolves.toBeUndefined();
    await runAfterTasks();
    expect(store.value).toMatchObject({ lastErrorCode: 'ECONNRESET', consecutiveFailures: 1 });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await wakeWorker();
    await runAfterTasks();
    expect(store.value).toMatchObject({ lastErrorCode: 'ECONNRESET', consecutiveFailures: 0 });
    expect((store.value as { lastSuccessAt: string | null }).lastSuccessAt).not.toBeNull();
  });
});
