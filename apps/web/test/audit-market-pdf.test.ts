import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPANION_DOCUMENTS, REPORT_DOCUMENTS, type ReportDocument } from '@storelens/shared';

/**
 * Regression: a reused (cached) audit adopts a new market choice, so the hosted PDFs of its
 * report pack (the full report and its four companions) rendered for the old market must not
 * keep being served. Synthetic rows only, on in-memory Audit and AuditDocument tables.
 */

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const deps = vi.hoisted(() => ({
  audits: [] as Array<Record<string, unknown>>,
  documents: [] as Array<Record<string, unknown>>,
  writes: [] as string[],
  transactions: 0,
  enqueuePdf: vi.fn(async (_id: string, _document?: string, _requestedAt?: Date) => 'pdf-job'),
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

/** Equality, `{ in: [...] }` and the (auditId, type) compound key: what these queries use. */
function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === 'auditId_type') return matches(row, v as Where);
    if (v && typeof v === 'object' && 'in' in v) return (v.in as unknown[]).includes(row[k]);
    return row[k] === v;
  });
}
const project = (row: Row, select?: Record<string, unknown>) =>
  select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]])) : { ...row };

function table(rows: () => Row[], name: string) {
  return {
    findUnique: async ({ where, select }: { where: Where; select?: Row }) => {
      const row = rows().find((r) => matches(r, where));
      return row ? project(row, select) : null;
    },
    update: ({ where, data }: { where: Where; data: Row }) =>
      lazy(() => {
        const row = rows().find((r) => matches(r, where));
        if (!row) throw new Error('Record to update not found.');
        Object.assign(row, data);
        deps.writes.push(`${name}.update`);
        return { ...row };
      }),
    updateMany: ({ where, data }: { where: Where; data: Row }) =>
      lazy(() => {
        const hit = rows().filter((r) => matches(r, where));
        for (const row of hit) Object.assign(row, data);
        deps.writes.push(`${name}.updateMany`);
        return { count: hit.length };
      }),
  };
}

const fakeDb = {
  audit: {
    ...table(() => deps.audits, 'audit'),
    count: async () => 0,
    // The cache lookup: every row stands in for a recent, finished audit of the same store page.
    findMany: async ({ select }: { select?: Row }) => deps.audits.map((r) => project(r, select)),
  },
  auditDocument: {
    ...table(() => deps.documents, 'auditDocument'),
    upsert: async ({ where, create, update }: { where: Where; create: Row; update: Row }) => {
      const row = deps.documents.find((r) => matches(r, where));
      if (row) return Object.assign(row, update);
      deps.documents.push({ ...create });
      return create;
    },
    deleteMany: ({ where }: { where: Where }) =>
      lazy(() => {
        const before = deps.documents.length;
        deps.documents = deps.documents.filter((r) => !matches(r, where));
        deps.writes.push('auditDocument.deleteMany');
        return { count: before - deps.documents.length };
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
const REQUESTED = new Date('2026-12-11T09:00:00Z');
const fileUrl = (document: ReportDocument) =>
  `https://storage.example.com/audits/${AUDIT_ID}/k-${document}/Example-Store-${document}.pdf`;

type PdfStatus = 'queued' | 'rendering' | 'ready' | 'failed';

/** A finished US audit of a synthetic store, with each document's hosted PDF in `status`. */
function seed(
  status: Partial<Record<ReportDocument, PdfStatus>> = {},
  market: Row = {},
): { audit: Row } {
  const full = status.audit;
  const audit: Row = {
    id: AUDIT_ID,
    userId: 'u-owner',
    claimTokenHash: null,
    status: 'done',
    targetMarket: 'US',
    additionalMarkets: [],
    marketShares: null,
    pdfStatus: full ?? null,
    pdfKey: full === 'ready' ? `audits/${AUDIT_ID}/k-audit/report.pdf` : null,
    pdfUrl: full === 'ready' ? fileUrl('audit') : null,
    pdfRequestedAt: full ? REQUESTED : null,
    ...market,
  };
  deps.audits = [audit];
  deps.documents = COMPANION_DOCUMENTS.filter((type) => status[type]).map((type) => ({
    auditId: AUDIT_ID,
    type,
    status: status[type],
    storageKey: status[type] === 'ready' ? `audits/${AUDIT_ID}/k-${type}/${type}.pdf` : null,
    url: status[type] === 'ready' ? fileUrl(type) : null,
    requestedAt: REQUESTED,
  }));
  return { audit };
}
const allFive = (status: PdfStatus) =>
  Object.fromEntries(REPORT_DOCUMENTS.map((d) => [d, status])) as Record<ReportDocument, PdfStatus>;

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
const pdfUrl = (document: ReportDocument) =>
  `http://localhost:3000/api/audits/${AUDIT_ID}/pdf?type=${document}`;
const pdfGet = async (document: ReportDocument) =>
  (await pdfRoute.GET(new Request(pdfUrl(document)), ctx)).json();
const pdfPost = (document: ReportDocument) =>
  pdfRoute.POST(new Request(pdfUrl(document), { method: 'POST' }), ctx);
const everyGet = () => Promise.all(REPORT_DOCUMENTS.map((d) => pdfGet(d)));

beforeEach(() => {
  deps.audits = [];
  deps.documents = [];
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

describe('createAudit: a cached audit whose market changes', () => {
  it('takes all five hosted PDFs back to "not created", so each can be created again', async () => {
    const { audit } = seed(allFive('ready'));
    expect(await everyGet()).toEqual(
      REPORT_DOCUMENTS.map((type) => ({ type, status: 'ready', url: fileUrl(type) })),
    );

    const result = await resubmit({ targetMarket: 'GB' });

    expect(result).toEqual({ auditId: AUDIT_ID, cached: true });
    expect(audit.targetMarket).toBe('GB');
    expect(audit).toMatchObject({
      pdfStatus: null,
      pdfKey: null,
      pdfUrl: null,
      pdfRequestedAt: null,
    });
    expect(deps.documents).toEqual([]);
    // Market and PDF reset are written together.
    expect(deps.transactions).toBe(1);
    // Stored files are never deleted: no cleanup job, and no new audit either.
    expect(deps.enqueueAuditAssetCleanup).not.toHaveBeenCalled();
    expect(deps.enqueueAudit).not.toHaveBeenCalled();

    // No stale link is served any more...
    expect(await everyGet()).toEqual(
      REPORT_DOCUMENTS.map((type) => ({ type, status: null, url: null })),
    );
    // ...and the owner can create every document again, each job carrying its request.
    for (const document of REPORT_DOCUMENTS) {
      const post = await pdfPost(document);
      expect(post.status).toBe(202);
      expect(await post.json()).toEqual({ type: document, status: 'queued', url: null });
    }
    expect(deps.enqueuePdf).toHaveBeenCalledTimes(5);
    for (const [id, document, requestedAt] of deps.enqueuePdf.mock.calls) {
      expect(id).toBe(AUDIT_ID);
      const row =
        document === 'audit'
          ? { requestedAt: audit.pdfRequestedAt, status: audit.pdfStatus }
          : deps.documents.find((d) => d.type === document);
      expect(row).toMatchObject({ status: 'queued' });
      expect(requestedAt).toBeInstanceOf(Date);
      expect(row?.requestedAt).toBe(requestedAt);
    }
  });

  it('withdraws renders in progress: they may have read the old market', async () => {
    const { audit } = seed({ audit: 'rendering', roadmap: 'rendering', findings: 'ready' });
    await resubmit({ targetMarket: 'GB' });
    // A cleared request means the worker will not mark those renders ready (worker tests).
    expect(audit).toMatchObject({ pdfStatus: null, pdfRequestedAt: null });
    expect(deps.documents).toEqual([]);
    expect(await everyGet()).toEqual(
      REPORT_DOCUMENTS.map((type) => ({ type, status: null, url: null })),
    );
  });

  it('leaves queued and failed renders alone: a queued job reads the new market when it runs', async () => {
    const { audit } = seed({
      audit: 'queued',
      roadmap: 'queued',
      findings: 'failed',
      experiments: 'ready',
    });
    await resubmit({ targetMarket: 'GB' });
    expect(audit).toMatchObject({ pdfStatus: 'queued', pdfRequestedAt: REQUESTED });
    expect(deps.documents.map((d) => [d.type, d.status, d.requestedAt])).toEqual([
      ['roadmap', 'queued', REQUESTED],
      ['findings', 'failed', REQUESTED],
    ]);
    expect(await everyGet()).toEqual([
      { type: 'audit', status: 'queued', url: null },
      { type: 'roadmap', status: 'queued', url: null },
      { type: 'findings', status: 'failed', url: null },
      { type: 'experiments', status: null, url: null },
      { type: 'technical', status: null, url: null },
    ]);
  });

  it('resets when only the other markets or their shares change', async () => {
    seed(allFive('ready'), { additionalMarkets: ['GB'], marketShares: { US: 70, GB: 30 } });
    await resubmit({
      targetMarket: 'US',
      additionalMarkets: ['GB'],
      marketShares: { US: 50, GB: 50 },
    });
    expect(deps.audits[0]).toMatchObject({ marketShares: { US: 50, GB: 50 }, pdfStatus: null });
    expect(deps.documents).toEqual([]);

    seed(allFive('ready'), { additionalMarkets: ['GB'] });
    await resubmit({ targetMarket: 'US', additionalMarkets: ['GB', 'DE'] });
    expect(deps.audits[0]).toMatchObject({ pdfStatus: null });
    expect(deps.documents).toEqual([]);
  });
});

describe('createAudit: a cached audit rerun with the same market', () => {
  it('keeps all five ready PDFs (no reset, no re-render)', async () => {
    const { audit } = seed(allFive('ready'), {
      additionalMarkets: ['GB'],
      marketShares: { GB: 30, US: 70 },
    });
    const before = structuredClone({ audit, documents: deps.documents });
    await resubmit({
      targetMarket: 'US',
      additionalMarkets: ['GB'],
      marketShares: { US: 70, GB: 30 },
    });
    expect({ audit, documents: deps.documents }).toEqual(before);
    expect(deps.transactions).toBe(0);
    expect(await everyGet()).toEqual(
      REPORT_DOCUMENTS.map((type) => ({ type, status: 'ready', url: fileUrl(type) })),
    );
    // Asking again hands back the same files instead of rendering.
    for (const document of REPORT_DOCUMENTS)
      expect(await (await pdfPost(document)).json()).toEqual({
        type: document,
        status: 'ready',
        url: fileUrl(document),
      });
    expect(deps.enqueuePdf).not.toHaveBeenCalled();
  });

  it('keeps the PDFs when the shares are left out (the stored shares still apply)', async () => {
    const { audit } = seed(allFive('ready'), {
      additionalMarkets: ['GB'],
      marketShares: { US: 70, GB: 30 },
    });
    await resubmit({ targetMarket: 'US', additionalMarkets: ['GB'] });
    expect(audit).toMatchObject({ marketShares: { US: 70, GB: 30 }, pdfStatus: 'ready' });
    expect(deps.documents).toHaveLength(4);
  });

  it('changes nothing when the request names no market', async () => {
    const { audit } = seed(allFive('ready'));
    await resubmit({});
    expect(audit).toMatchObject({ targetMarket: 'US', pdfStatus: 'ready' });
    expect(deps.documents).toHaveLength(4);
    expect(deps.writes).toEqual([]);
  });
});
