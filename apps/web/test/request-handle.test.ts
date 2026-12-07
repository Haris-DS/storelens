import type * as NextServer from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const sentry = vi.hoisted(() => ({
  captureException: vi.fn(),
  flush: vi.fn(async () => true),
  request: undefined as { method?: string; url?: string } | undefined,
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: sentry.captureException,
  flush: sentry.flush,
  getIsolationScope: () => ({
    getScopeData: () => ({ sdkProcessingMetadata: { normalizedRequest: sentry.request } }),
  }),
}));

const afterTasks = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  after: (task: () => Promise<unknown>) => void afterTasks.push(task),
}));

const { ApiError, handle } = await import('@/lib/request');
const { routeTag } = await import('@/lib/observability');

beforeEach(() => {
  sentry.captureException.mockClear();
  sentry.flush.mockClear();
  sentry.request = undefined;
  afterTasks.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('handle()', () => {
  it('reports unexpected errors to Sentry with method and route tags, then answers 500', async () => {
    sentry.request = {
      method: 'post',
      url: 'https://app.test/api/audits/cmb2x9k0d0000abcd1234efgh/retry?email=jane@example.com',
    };
    const error = new Error('database exploded');
    const res = await handle(async () => {
      throw error;
    });

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' },
    });
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    expect(sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { area: 'api', method: 'POST', route: '/api/audits/[id]/retry' },
    });
    // Flushed after the response, so a frozen serverless instance still delivers the event.
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]?.();
    expect(sentry.flush).toHaveBeenCalledWith(2_000);
  });

  it('does not report expected ApiErrors', async () => {
    const res = await handle(async () => {
      throw new ApiError(404, 'NOT_FOUND', 'Audit not found.');
    });
    expect(res.status).toBe(404);
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(afterTasks).toHaveLength(0);
  });

  it('still reports (without tags) when no request data is available', async () => {
    const res = await handle(async () => {
      throw new TypeError('boom');
    });
    expect(res.status).toBe(500);
    expect(sentry.captureException).toHaveBeenCalledWith(expect.any(TypeError), {
      tags: { area: 'api' },
    });
  });

  it('passes successful responses through untouched', async () => {
    const res = await handle(async () => Response.json({ ok: true }));
    expect(res.status).toBe(200);
    expect(sentry.captureException).not.toHaveBeenCalled();
  });
});

describe('routeTag', () => {
  it('collapses ids and tokens so tags stay low-cardinality', () => {
    expect(routeTag('/api/audits/cmb2x9k0d0000abcd1234efgh')).toBe('/api/audits/[id]');
    expect(routeTag('/api/admin/users/42/role')).toBe('/api/admin/users/[id]/role');
    expect(routeTag('/api/shopify/pixels/pk_live123')).toBe('/api/shopify/pixels/[redacted]');
    expect(routeTag('/api/admin/plan-requests')).toBe('/api/admin/plan-requests');
  });
});
