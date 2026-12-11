import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression: a reused (cached) audit adopts a new market choice, so a hosted PDF rendered for
 * the old market must not keep being served. Synthetic rows only, on an in-memory audit table.
 */

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

type Row = Record<string, unknown> & { id: string };
type Args = {
  where?: Record<string, unknown>;
  data?: Record<string, unknown>;
  select?: Record<string, boolean>;
};

const deps = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown> & { id: string }>,
  writes: [] as string[],
  transactions: 0,
  enqueuePdf: vi.fn(async (_id: string) => 'pdf-job'),
  enqueueAudit: vi.fn(async (_id: string) => 'audit-job'),
  enqueueAuditAssetCleanup: vi.fn(async (_ids: string[]) => undefined),
}));

/** Queries stay lazy, as Prisma's do, so a batch `$transaction([...])` runs them together. */
function lazy<T>(run: () => T) {
  return {
    run,
    then<R1, R2>(ok?: (v: T) => R1, fail?: (e: unknown) => R2) {
      return Promise.resolve().then(run).then(ok, fail);
    },
  };
}
const matches = (row: Row, where: Record<string, unknown> = {}) =>
  Object.entries(where).every(([k, v]) => row[k] === v);
const project = (row: Row, select?: Record<string, boolean>) =>
  select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]])) : { ...row };

const fakeDb = {
  audit: {
    count: async () => 0,
    // The cache lookup: every row stands in for a recent, finished audit of the same store page.
    findMany: async ({ select }: Args) => deps.rows.map((r) => project(r, select)),
    findUnique: async ({ where, select }: Args) => {
      const row = deps.rows.find((r) => matches(r, where));
      return row ? project(row, select) : null;
    },
    update: ({ where, data }: Args) =>
      lazy(() => {
        const row = deps.rows.find((r) => matches(r, where));
        if (!row) throw new Error('Record to update not found.');
        Object.assign(row, data);
        deps.writes.push(`update:${Object.keys(data ?? {}).join(',')}`);
        return { ...row };
      }),
    updateMany: ({ where, data }: Args) =>
      lazy(() => {
        const hit = deps.rows.filter((r) => matches(r, where));
        for (const row of hit) Object.assign(row, data);
        deps.writes.push(`updateMany:${Object.keys(data ?? {}).join(',')}`);
        return { count: hit.length };
      }),
  },
  $transaction: async (ops: Array<{ run: () => unknown }>) => {
    deps.transactions += 1;
    return ops.map((op) => op.run());
  },
};

vi.mock('@/lib/db', () => ({ db: () => fakeDb }));
vi.mock('@/lib/auth', () => ({
  currentUser: async () => ({ id: 'u-owner', role: 'user', status: 'active' }),
}));
vi.mock('@/lib/claim', () => ({
  hasValidClaim: async () => false,
  newClaimToken: () => ({ token: 't', hash: 'h' }),
  setClaimCookie: async () => undefined,
}));
vi.mock('@/lib/billing', () => ({
  entitlementsFor: async () => null,
  usageSince: async () => ({ audits: 0, storeIds: new Set() }),
  featuresForOwner: async () => ({ pdfExport: true }),
}));
vi.mock('@/lib/queue', () => ({
  enqueueAudit: deps.enqueueAudit,
  enqueuePdf: deps.enqueuePdf,
  enqueueAuditAssetCleanup: deps.enqueueAuditAssetCleanup,
}));

const { createAudit, marketChoiceChanged } = await import('@/lib/audits');
const pdfRoute = await import('@/app/api/audits/[id]/pdf/route');

const AUDIT_ID = 'audit-cached-1';
const STALE_URL = 'https://storage.example.com/audits/audit-cached-1/report-abc.pdf';
const readyPdf = {
  pdfStatus: 'ready',
  pdfKey: 'audits/audit-cached-1/report-abc.pdf',
  pdfUrl: STALE_URL,
  pdfRequestedAt: new Date('2026-12-11T09:00:00Z'),
};

function seed(overrides: Record<string, unknown> = {}): Row {
  const row: Row = {
    id: AUDIT_ID,
    userId: 'u-owner',
    claimTokenHash: null,
    status: 'done',
    targetMarket: 'US',
    additionalMarkets: [],
    marketShares: null,
    ...readyPdf,
    ...overrides,
  };
  deps.rows = [row];
  return row;
}

/** The owner resubmits the same store from the audit form. */
const resubmit = (market: {
  targetMarket?: string;
  additionalMarkets?: string[];
  marketShares?: Record<string, number>;
}) =>
  createAudit({
    url: 'https://shop.example.com',
    ipHash: 'ip-hash-test',
    userId: 'u-owner',
    ...market,
  });

const ctx = { params: Promise.resolve({ id: AUDIT_ID }) };
const pdfGet = async () => (await pdfRoute.GET(new Request('http://localhost/x'), ctx)).json();
const pdfPost = () => pdfRoute.POST(new Request('http://localhost/x', { method: 'POST' }), ctx);

const pdfFields = (row: Row) => ({
  pdfStatus: row.pdfStatus,
  pdfKey: row.pdfKey,
  pdfUrl: row.pdfUrl,
  pdfRequestedAt: row.pdfRequestedAt,
});
const NOT_CREATED = { pdfStatus: null, pdfKey: null, pdfUrl: null, pdfRequestedAt: null };

beforeEach(() => {
  deps.rows = [];
  deps.writes = [];
  deps.transactions = 0;
  deps.enqueuePdf.mockClear();
  deps.enqueueAudit.mockClear();
  deps.enqueueAuditAssetCleanup.mockClear();
});

describe('marketChoiceChanged', () => {
  const base = { targetMarket: 'US', additionalMarkets: ['GB', 'DE'], marketShares: null };

  it('is false for the same choice, whatever the key order of the shares', () => {
    expect(marketChoiceChanged(base, { ...base })).toBe(false);
    expect(
      marketChoiceChanged(
        { ...base, marketShares: { US: 60, GB: 30, DE: 10 } },
        { ...base, marketShares: { DE: 10, GB: 30, US: 60 } },
      ),
    ).toBe(false);
  });

  it('is true when the main market, the other markets, their order or a share changes', () => {
    expect(marketChoiceChanged(base, { ...base, targetMarket: 'GB' })).toBe(true);
    expect(marketChoiceChanged(base, { ...base, additionalMarkets: ['GB'] })).toBe(true);
    expect(marketChoiceChanged(base, { ...base, additionalMarkets: ['DE', 'GB'] })).toBe(true);
    expect(marketChoiceChanged(base, { ...base, marketShares: { US: 70, GB: 30 } })).toBe(true);
    expect(
      marketChoiceChanged(
        { ...base, marketShares: { US: 60, GB: 40 } },
        { ...base, marketShares: { US: 50, GB: 50 } },
      ),
    ).toBe(true);
  });
});

describe('createAudit reusing a cached audit with another market', () => {
  it('resets a ready hosted PDF, so a new one can be created for the new market', async () => {
    const row = seed();
    expect(await pdfGet()).toEqual({ status: 'ready', url: STALE_URL });

    const result = await resubmit({ targetMarket: 'GB' });

    expect(result).toEqual({ auditId: AUDIT_ID, cached: true });
    expect(row.targetMarket).toBe('GB');
    expect(pdfFields(row)).toEqual(NOT_CREATED);
    // Market and PDF reset are written together.
    expect(deps.transactions).toBe(1);
    // The stored file is never deleted: no cleanup job, no new audit.
    expect(deps.enqueueAuditAssetCleanup).not.toHaveBeenCalled();
    expect(deps.enqueueAudit).not.toHaveBeenCalled();

    // The stale link is no longer served, and the owner can create a PDF again.
    expect(await pdfGet()).toEqual({ status: null, url: null });
    const post = await pdfPost();
    expect(post.status).toBe(202);
    expect(await post.json()).toEqual({ status: 'queued', url: null });
    expect(deps.enqueuePdf).toHaveBeenCalledWith(AUDIT_ID);
    expect(row.pdfStatus).toBe('queued');
  });

  it('resets a ready PDF when only the other markets or their shares change', async () => {
    const row = seed({ additionalMarkets: ['GB'], marketShares: { US: 70, GB: 30 } });
    await resubmit({
      targetMarket: 'US',
      additionalMarkets: ['GB'],
      marketShares: { US: 50, GB: 50 },
    });
    expect(row.marketShares).toEqual({ US: 50, GB: 50 });
    expect(pdfFields(row)).toEqual(NOT_CREATED);

    seed({ additionalMarkets: ['GB'] });
    await resubmit({ targetMarket: 'US', additionalMarkets: ['GB', 'DE'] });
    expect(pdfFields(deps.rows[0]!)).toEqual(NOT_CREATED);
  });

  it('keeps the PDF when the same market is chosen again (no needless re-render)', async () => {
    const row = seed({ additionalMarkets: ['GB'], marketShares: { GB: 30, US: 70 } });
    await resubmit({
      targetMarket: 'US',
      additionalMarkets: ['GB'],
      marketShares: { US: 70, GB: 30 },
    });
    expect(pdfFields(row)).toEqual(readyPdf);
    expect(deps.transactions).toBe(0);
    expect(await pdfGet()).toEqual({ status: 'ready', url: STALE_URL });
  });

  it('keeps the PDF when the shares are left out (the stored shares still apply)', async () => {
    const row = seed({ additionalMarkets: ['GB'], marketShares: { US: 70, GB: 30 } });
    await resubmit({ targetMarket: 'US', additionalMarkets: ['GB'] });
    expect(row.marketShares).toEqual({ US: 70, GB: 30 });
    expect(pdfFields(row)).toEqual(readyPdf);
  });

  it('changes nothing when the request names no market', async () => {
    const row = seed();
    await resubmit({});
    expect(row.targetMarket).toBe('US');
    expect(pdfFields(row)).toEqual(readyPdf);
    expect(deps.writes).toEqual([]);
  });

  it('leaves a queued render alone: the worker renders the report as it is when the job runs', async () => {
    const queued = { pdfStatus: 'queued', pdfKey: null, pdfUrl: null };
    const row = seed(queued);
    await resubmit({ targetMarket: 'GB' });
    expect(row.targetMarket).toBe('GB');
    expect(row).toMatchObject(queued);
    expect(await pdfGet()).toEqual({ status: 'queued', url: null });
  });

  it('leaves a failed render alone (its old link is never served)', async () => {
    const failed = { pdfStatus: 'failed', pdfUrl: STALE_URL };
    const row = seed(failed);
    await resubmit({ targetMarket: 'GB' });
    expect(row).toMatchObject(failed);
    expect(await pdfGet()).toEqual({ status: 'failed', url: null });
  });
});
