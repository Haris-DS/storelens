import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), flush: vi.fn() }));

const deps = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  ping: vi.fn(),
  waitUntilReady: vi.fn(),
  getWaitingCount: vi.fn(),
  getJobs: vi.fn(),
  findUnique: vi.fn(),
  auditCount: vi.fn(),
  auditFindFirst: vi.fn(),
  adminOrNull: vi.fn(),
  dispatchConfigured: true,
}));

vi.mock('@/lib/db', () => ({
  db: () => ({
    $queryRaw: deps.queryRaw,
    platformSetting: { findUnique: deps.findUnique },
    audit: { count: deps.auditCount, findFirst: deps.auditFindFirst },
  }),
}));
vi.mock('@/lib/queue', () => {
  const queue = {
    waitUntilReady: deps.waitUntilReady,
    getWaitingCount: deps.getWaitingCount,
    getJobs: deps.getJobs,
  };
  return { queues: () => ({ redis: { ping: deps.ping }, audit: queue, pdf: queue }) };
});
vi.mock('@/lib/env', () => ({
  env: () =>
    deps.dispatchConfigured
      ? { WORKER_DISPATCH_REPO: 'acme/storelens', WORKER_DISPATCH_TOKEN: 'dummy-test-value-123456' }
      : {},
}));
vi.mock('@/lib/admin-billing', () => ({ adminOrNull: deps.adminOrNull }));

const { probe, runHealthChecks, workerWarnings } = await import('@/lib/health');
const { GET } = await import('@/app/api/health/route');

const NOW = Date.parse('2026-12-01T12:00:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  deps.dispatchConfigured = true;
  deps.queryRaw.mockResolvedValue([{ ok: 1 }]);
  deps.waitUntilReady.mockResolvedValue(undefined);
  deps.ping.mockResolvedValue('PONG');
  deps.getWaitingCount.mockResolvedValue(2);
  deps.getJobs.mockResolvedValue([{ timestamp: Date.now() - 90_000 }]);
  deps.findUnique.mockResolvedValue({
    key: 'status.worker_dispatch',
    value: {
      lastSuccessAt: '2026-12-01T11:00:00.000Z',
      lastFailureAt: null,
      lastErrorCode: null,
      consecutiveFailures: 0,
    },
  });
  deps.adminOrNull.mockResolvedValue(null);
});

describe('probe', () => {
  it('times out slow checks and never leaks a late rejection', async () => {
    const result = await probe(
      () => new Promise((_, reject) => setTimeout(() => reject(new Error('late')), 30)),
      5,
    );
    expect(result).toMatchObject({ ok: false, error: 'TIMEOUT' });
    await new Promise((resolve) => setTimeout(resolve, 50)); // the late rejection stays handled
  });

  it('reports error codes, not messages', async () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:6379'), {
      code: 'ECONNREFUSED',
    });
    expect(await probe(() => Promise.reject(refused))).toMatchObject({
      ok: false,
      error: 'ECONNREFUSED',
    });
  });
});

describe('runHealthChecks', () => {
  it('is ok when the database answers SELECT 1 and Redis answers PING', async () => {
    const checks = await runHealthChecks();
    expect(checks.status).toBe('ok');
    expect(deps.queryRaw).toHaveBeenCalled();
    expect(deps.ping).toHaveBeenCalled();
  });

  it('is degraded when either dependency fails', async () => {
    deps.ping.mockRejectedValue(new Error('Connection is closed.'));
    const checks = await runHealthChecks();
    expect(checks).toMatchObject({ status: 'degraded', db: { ok: true }, redis: { ok: false } });
  });
});

describe('GET /api/health', () => {
  it('tells the public only ok / degraded, never cached', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ status: 'ok' });

    deps.queryRaw.mockRejectedValue(Object.assign(new Error('db down'), { code: 'P1001' }));
    const down = await GET();
    expect(down.status).toBe(503);
    expect(down.headers.get('cache-control')).toBe('no-store');
    expect(await down.json()).toEqual({ status: 'degraded' });
  });

  it('gives staff the details', async () => {
    deps.adminOrNull.mockResolvedValue({ id: 'staff-1', role: 'admin', status: 'active' });
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123def456');
    const res = await GET();
    vi.unstubAllEnvs();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      status: 'ok',
      commit: 'abc123def456',
      db: { ok: true },
      redis: { ok: true },
      queues: { audit: { waiting: 2, oldestWaitingSeconds: 90 } },
      workerDispatch: {
        configured: true,
        status: { lastSuccessAt: '2026-12-01T11:00:00.000Z', consecutiveFailures: 0 },
      },
    });
  });

  it('falls back to the public answer when the staff lookup fails', async () => {
    deps.adminOrNull.mockRejectedValue(new Error('auth down'));
    const res = await GET();
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});

describe('workerWarnings', () => {
  const healthy = {
    dispatchConfigured: true,
    dispatch: {
      lastSuccessAt: new Date(NOW - 60_000).toISOString(),
      lastFailureAt: null,
      lastErrorCode: null,
      consecutiveFailures: 0,
    },
    backlog: { waiting: 1, oldestWaitingSeconds: 30 },
    stuckQueued: { count: 0, oldestCreatedAt: null },
  };

  it('is quiet when the worker is being started and jobs are picked up', () => {
    expect(workerWarnings(healthy)).toEqual([]);
  });

  it('warns when the last dispatch failed', () => {
    const warnings = workerWarnings({
      ...healthy,
      dispatch: { ...healthy.dispatch, lastErrorCode: 'HTTP_401', consecutiveFailures: 3 },
    });
    expect(warnings).toEqual([expect.objectContaining({ kind: 'dispatch_failing', failures: 3 })]);
  });

  it('warns when an audit has been queued for more than 10 minutes', () => {
    expect(
      workerWarnings({ ...healthy, backlog: { waiting: 4, oldestWaitingSeconds: 11 * 60 } }),
    ).toEqual([{ kind: 'queue_backlog', waiting: 4, oldestWaitingSeconds: 660 }]);
    const oldest = new Date(NOW - 15 * 60_000);
    expect(
      workerWarnings({ ...healthy, stuckQueued: { count: 2, oldestCreatedAt: oldest } }),
    ).toEqual([{ kind: 'stuck_audits', count: 2, oldestCreatedAt: oldest }]);
  });

  it('warns when Redis does not answer, and ignores dispatch when it is not configured', () => {
    expect(
      workerWarnings({
        ...healthy,
        dispatchConfigured: false,
        dispatch: { ...healthy.dispatch, consecutiveFailures: 5 },
        backlog: null,
      }),
    ).toEqual([{ kind: 'redis_unreachable' }]);
  });
});
