import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPrismaClient, type PrismaClient } from '@storelens/db';
import { COMPANION_DOCUMENTS, REPORT_DOCUMENTS, type ReportDocument } from '@storelens/shared';

/**
 * A cached audit's market change on a real Postgres: row locks, and the array and JSON columns
 * as Postgres returns them. Runs only when TEST_DATABASE_URL points at a migrated database (CI
 * provides one). Synthetic rows only, under a unique example.com store, removed afterwards.
 */

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

type Pause = { reached: () => void; release: Promise<void> };

const state = vi.hoisted(() => ({
  db: null as unknown,
  userId: '',
  /** Holds the next cache lookup after it has read its rows. */
  pauseLookup: null as null | Pause,
  /** Holds the next market change inside its transaction, after its last write (locks held). */
  pauseChange: null as null | Pause,
  enqueuePdf: vi.fn(async (_id: string, _document?: string, _requestedAt?: Date) => 'pdf-job'),
}));

vi.mock('@/lib/db', () => ({ db: () => state.db }));
vi.mock('@/lib/auth', () => ({
  currentUser: async () => ({ id: state.userId, role: 'user', status: 'active' }),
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
  enqueueAudit: vi.fn(async () => 'audit-job'),
  enqueuePdf: state.enqueuePdf,
  enqueueAuditAssetCleanup: vi.fn(async () => undefined),
}));

const { createAudit } = await import('@/lib/audits');
const pdfRoute = await import('@/app/api/audits/[id]/pdf/route');

const url = process.env.TEST_DATABASE_URL;
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const domain = `market-lock-${suffix}.example.com`;
const REQUESTED = new Date('2026-12-11T09:00:00Z');
const fileUrl = (document: ReportDocument) =>
  `https://storage.example.com/${suffix}/us/${document}.pdf`;

/** Holds the next call at `name` and says when it got there. */
function pauseNext(name: 'pauseLookup' | 'pauseChange') {
  let reached = () => {};
  let release = () => {};
  const isReached = new Promise<void>((resolve) => (reached = resolve));
  state[name] = { reached, release: new Promise<void>((resolve) => (release = resolve)) };
  return { isReached, release: () => release() };
}

async function hold(name: 'pauseLookup' | 'pauseChange'): Promise<void> {
  const pause = state[name];
  if (!pause) return;
  state[name] = null;
  pause.reached();
  await pause.release;
}

describe.skipIf(!url)('createAudit: market change on Postgres', () => {
  let prisma: PrismaClient;
  let storeId = '';
  let auditId = '';

  beforeAll(async () => {
    prisma = createPrismaClient({ connectionString: url ?? '', maxConnections: 6 });
    state.db = prisma.$extends({
      query: {
        audit: {
          async findMany({ args, query }) {
            const rows = await query(args);
            await hold('pauseLookup');
            return rows;
          },
        },
        auditDocument: {
          async deleteMany({ args, query }) {
            const result = await query(args);
            await hold('pauseChange');
            return result;
          },
        },
      },
    });
    const user = await prisma.user.create({
      data: { id: `u-${suffix}`, email: `owner-${suffix}@example.com` },
    });
    state.userId = user.id;
    const store = await prisma.store.create({ data: { url: `https://${domain}`, domain } });
    storeId = store.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.store.deleteMany({ where: { domain } });
    await prisma.user.deleteMany({ where: { id: state.userId } });
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    state.enqueuePdf.mockClear();
    state.pauseLookup = null;
    state.pauseChange = null;
    await prisma.audit.deleteMany({ where: { storeId } });
  });

  type PdfStatus = 'queued' | 'ready';

  /** A finished US audit of the store, every document's PDF in `status` (requested earlier). */
  async function seed(status: PdfStatus = 'ready', market: object = {}): Promise<void> {
    const ready = status === 'ready';
    const audit = await prisma.audit.create({
      data: {
        storeId,
        userId: state.userId,
        shareToken: `tok-${suffix}-${Math.random().toString(36).slice(2, 10)}`,
        status: 'done',
        targetMarket: 'US',
        additionalMarkets: [],
        pdfStatus: status,
        pdfKey: ready ? `${suffix}/us/audit.pdf` : null,
        pdfUrl: ready ? fileUrl('audit') : null,
        pdfRequestedAt: REQUESTED,
        ...market,
        documents: {
          create: COMPANION_DOCUMENTS.map((type) => ({
            type,
            status,
            storageKey: ready ? `${suffix}/us/${type}.pdf` : null,
            url: ready ? fileUrl(type) : null,
            requestedAt: REQUESTED,
          })),
        },
      },
    });
    auditId = audit.id;
  }

  const resubmit = (market: {
    targetMarket?: string;
    additionalMarkets?: string[];
    marketShares?: Record<string, number>;
  }) =>
    createAudit({
      url: `https://${domain}`,
      ipHash: `ip-${suffix}`,
      userId: state.userId,
      ...market,
    });

  const ctx = () => ({ params: Promise.resolve({ id: auditId }) });
  const pdfUrl = (document: ReportDocument) =>
    `http://localhost:3000/api/audits/${auditId}/pdf?type=${document}`;
  const pdfGet = async (document: ReportDocument) =>
    (await pdfRoute.GET(new Request(pdfUrl(document)), ctx())).json();
  const pdfPost = (document: ReportDocument) =>
    pdfRoute.POST(new Request(pdfUrl(document), { method: 'POST' }), ctx());
  const everyGet = () => Promise.all(REPORT_DOCUMENTS.map((d) => pdfGet(d)));

  /**
   * The worker's writes for one render (apps/worker/src/jobs/pdf.ts, `setState`): each records a
   * state only while the document's row still holds the request the job was queued with.
   */
  async function workerRecords(
    document: ReportDocument,
    claim: Date,
    status: 'rendering' | 'ready',
  ): Promise<number> {
    const key = `${suffix}/gb/${document}.pdf`;
    const link = `https://storage.example.com/${key}`;
    if (document === 'audit') {
      const data =
        status === 'ready'
          ? { pdfStatus: status, pdfKey: key, pdfUrl: link }
          : { pdfStatus: status };
      return (
        await prisma.audit.updateMany({ where: { id: auditId, pdfRequestedAt: claim }, data })
      ).count;
    }
    const data = status === 'ready' ? { status, storageKey: key, url: link } : { status };
    const where = { auditId, type: document, requestedAt: claim };
    return (await prisma.auditDocument.updateMany({ where, data })).count;
  }

  function claimOf(document: ReportDocument): Date {
    const call = state.enqueuePdf.mock.calls.find(([, d]) => d === document);
    if (!call?.[2]) throw new Error(`no render queued for ${document}`);
    return call[2];
  }

  /** Waits until `count` statements of this database wait on a row lock held by an update. */
  async function waitingOnLocks(count: number): Promise<void> {
    // Within the default test timeout (5 s), so a failure names what was missing.
    for (let i = 0; i < 60; i += 1) {
      const [row] = await prisma.$queryRaw<Array<{ n: number }>>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND query ILIKE 'UPDATE "public"."Audit%'`;
      if ((row?.n ?? 0) >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`expected ${count} updates waiting on a lock`);
  }

  it('a delayed rerun compares with the market the audit holds now: the GB render in flight is never published', async () => {
    await seed('ready');

    // Rerun 1 (US) reads the cached audit while it is still US, then is held.
    const lookup = pauseNext('pauseLookup');
    const delayedUs = resubmit({ targetMarket: 'US' });
    await lookup.isReached;

    // Rerun 2 (GB) runs to the end: GB adopted, all five PDFs back to "not created".
    expect(await resubmit({ targetMarket: 'GB' })).toEqual({ auditId, cached: true });
    expect(await everyGet()).toEqual(
      REPORT_DOCUMENTS.map((type) => ({ type, status: null, url: null })),
    );

    // The owner creates the GB full report and roadmap, and the worker starts rendering both.
    const inFlight: ReportDocument[] = ['audit', 'roadmap'];
    for (const document of inFlight) expect((await pdfPost(document)).status).toBe(202);
    for (const document of inFlight)
      expect(await workerRecords(document, claimOf(document), 'rendering')).toBe(1);

    // Rerun 1 resumes: the audit holds GB, so its US choice is a real change.
    lookup.release();
    expect(await delayedUs).toEqual({ auditId, cached: true });

    // The GB renders finish, but neither is recorded: the US audit never serves a GB PDF.
    for (const document of inFlight)
      expect(await workerRecords(document, claimOf(document), 'ready')).toBe(0);
    const audit = await prisma.audit.findUniqueOrThrow({ where: { id: auditId } });
    expect(audit).toMatchObject({
      targetMarket: 'US',
      pdfStatus: null,
      pdfKey: null,
      pdfUrl: null,
      pdfRequestedAt: null,
    });
    expect(await prisma.auditDocument.count({ where: { auditId } })).toBe(0);
    expect(await everyGet()).toEqual(
      REPORT_DOCUMENTS.map((type) => ({ type, status: null, url: null })),
    );

    // Each of the five can be created again, on demand, for the US market.
    state.enqueuePdf.mockClear();
    for (const document of REPORT_DOCUMENTS) expect((await pdfPost(document)).status).toBe(202);
    expect(state.enqueuePdf).toHaveBeenCalledTimes(5);
  });

  it('a render cannot start while a market change is being written: it waits, then reads the new market', async () => {
    // Both renders were requested for US and are still queued.
    await seed('queued');

    // The GB change is held inside its transaction, after its writes, before it commits.
    const change = pauseNext('pauseChange');
    const toGb = resubmit({ targetMarket: 'GB' });
    await change.isReached;

    // The worker picks up both jobs: neither can be marked rendering until the change commits.
    const fullReport = workerRecords('audit', REQUESTED, 'rendering');
    const roadmap = workerRecords('roadmap', REQUESTED, 'rendering');
    await waitingOnLocks(2);

    change.release();
    expect(await toGb).toEqual({ auditId, cached: true });
    // A queued request is kept: each render starts now, after the change, so it reads GB.
    expect(await fullReport).toBe(1);
    expect(await roadmap).toBe(1);
    const audit = await prisma.audit.findUniqueOrThrow({ where: { id: auditId } });
    expect(audit).toMatchObject({ targetMarket: 'GB', pdfStatus: 'rendering' });
  });

  it('a same-market rerun keeps all five PDFs and their links, and writes nothing', async () => {
    await seed('ready', { additionalMarkets: ['GB'], marketShares: { US: 70, GB: 30 } });
    const before = await prisma.audit.findUniqueOrThrow({
      where: { id: auditId },
      include: { documents: { orderBy: { type: 'asc' } } },
    });

    // Same markets, the shares in another key order.
    await resubmit({
      targetMarket: 'US',
      additionalMarkets: ['GB'],
      marketShares: { GB: 30, US: 70 },
    });

    const after = await prisma.audit.findUniqueOrThrow({
      where: { id: auditId },
      include: { documents: { orderBy: { type: 'asc' } } },
    });
    expect(after).toEqual(before);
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
    expect(state.enqueuePdf).not.toHaveBeenCalled();
  });
});
