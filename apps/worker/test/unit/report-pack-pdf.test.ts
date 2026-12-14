import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_LOGO_MAX_BYTES, type PageCapture } from '@storelens/shared';
import type { Env } from '../../src/env';
import type { Storage } from '../../src/services/storage';

// Synthetic audit on a reserved host. Playwright is replaced by a fake browser whose print page
// reports the document it rendered, so the job's type handling is tested without Chromium.

const browserState = vi.hoisted(() => ({
  visited: [] as string[],
  /** Document the fake print page says it rendered (undefined = the type requested; null = a
   * page without the marker, as served by a web release older than the pack). */
  renders: undefined as string | null | undefined,
  /** Runs when the print page loads: lets a test change the audit while a render is running. */
  onGoto: undefined as (() => void) | undefined,
}));

vi.mock('playwright', () => ({
  chromium: {
    launch: async () => ({
      newContext: async () => ({
        newPage: async () => {
          let url = '';
          return {
            goto: async (u: string) => {
              url = u;
              browserState.visited.push(u);
              browserState.onGoto?.();
            },
            waitForSelector: async () => null,
            getAttribute: async () =>
              browserState.renders !== undefined
                ? browserState.renders
                : (url.match(/\/print\/(\w+)$/)?.[1] ?? 'audit'),
            emulateMedia: async () => undefined,
            pdf: async () => Buffer.from('%PDF-1.7'),
          };
        },
      }),
      close: async () => undefined,
    }),
  },
}));

const { runPdfJob, printPath } = await import('../../src/jobs/pdf');
const { captureBrand, brandPage } = await import('../../src/pipeline/steps/brand');

type Row = Record<string, unknown>;

/** When the web app stamped the render request on the document's row (markQueued). */
const REQUESTED = new Date('2026-10-30T08:05:00Z');
const sameTime = (a: unknown, b: unknown) =>
  ((a as Date | null | undefined)?.getTime() ?? null) ===
  ((b as Date | null | undefined)?.getTime() ?? null);

function fakePrisma() {
  const audit: Row = { pdfStatus: null, pdfKey: null, pdfUrl: null };
  /** The full report's `pdfRequestedAt`, kept apart so `audit` shows only what renders write. */
  const request = { audit: REQUESTED as Date | null };
  const documents: Row[] = [];
  const prisma = {
    audit: {
      findUnique: async ({ select }: { select: Row }) =>
        'pdfRequestedAt' in select
          ? { pdfRequestedAt: request.audit }
          : {
              id: 'a1',
              shareToken: 'tok',
              status: 'done',
              createdAt: new Date('2026-10-30T08:00:00Z'),
              finishedAt: new Date('2026-10-30T08:02:00Z'),
              brand: {
                name: 'Northwind Supply',
                nameSource: 'site_name',
                logoSourceUrl: null,
                logo: null,
                capturedAt: '2026-10-30T08:01:00.000Z',
              },
              store: { domain: 'northwind.example', brandName: null },
            },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        if (!sameTime(where.pdfRequestedAt, request.audit)) return { count: 0 };
        Object.assign(audit, data);
        return { count: 1 };
      },
    },
    auditDocument: {
      findUnique: async ({ where }: { where: { auditId_type: { type: string } } }) => {
        const row = documents.find((d) => d.type === where.auditId_type.type);
        return row ? { requestedAt: row.requestedAt } : null;
      },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = documents.filter(
          (d) => d.type === where.type && sameTime(d.requestedAt, where.requestedAt),
        );
        for (const row of hit) Object.assign(row, data);
        return { count: hit.length };
      },
    },
  };
  /** What the web app's POST does before queuing a companion: a queued row holding the request. */
  const requestDocument = (type: string, requestedAt = REQUESTED) =>
    documents.push({ type, status: 'queued', requestedAt });
  /** What a market change does to a ready or rendering PDF: its request is withdrawn. */
  const changeMarket = () => {
    Object.assign(audit, { pdfStatus: null, pdfKey: null, pdfUrl: null });
    request.audit = null;
    documents.splice(0, documents.length);
  };
  return { prisma, audit, request, documents, requestDocument, changeMarket };
}

function fakeStorage(onPut?: () => void) {
  const puts: string[] = [];
  const types: string[] = [];
  const storage = {
    put: async (key: string, _bytes: Buffer, contentType: string) => {
      puts.push(key);
      types.push(contentType);
      onPut?.();
      return { key, url: `https://files.example/${key}` };
    },
  } as unknown as Storage;
  return { storage, puts, types };
}

const env = { NEXT_PUBLIC_APP_URL: 'https://app.example/', BROWSER_SANDBOX: true } as Env;

beforeEach(() => {
  browserState.visited = [];
  browserState.renders = undefined;
  browserState.onGoto = undefined;
});

describe('PDF job: one stored file per document type', () => {
  it('renders each companion from its own print page into its own row', async () => {
    const { prisma, audit, documents, requestDocument } = fakePrisma();
    const { storage, puts } = fakeStorage();
    requestDocument('roadmap');
    await runPdfJob({ auditId: 'a1', document: 'roadmap', prisma: prisma as never, env, storage });
    expect(browserState.visited).toEqual(['https://app.example/r/tok/print/roadmap']);
    expect(puts[0]).toMatch(
      /^audits\/a1\/[A-Za-z0-9_-]{16}\/Northwind-Supply-30-60-90-Day-Growth-Roadmap-2026-10-30\.pdf$/,
    );
    expect(documents).toEqual([
      expect.objectContaining({ type: 'roadmap', status: 'ready', storageKey: puts[0] }),
    ]);
    // The full report's PDF fields are untouched by a companion render.
    expect(audit).toEqual({ pdfStatus: null, pdfKey: null, pdfUrl: null });
  });

  it('keeps the full report on the audit row, under its own file name', async () => {
    const { prisma, audit, documents } = fakePrisma();
    const { storage, puts } = fakeStorage();
    await runPdfJob({ auditId: 'a1', prisma: prisma as never, env, storage });
    expect(browserState.visited).toEqual(['https://app.example/r/tok/print']);
    expect(puts[0]).toMatch(
      /Northwind-Supply-CRO-Sales-Growth-Intelligence-Audit-2026-10-30\.pdf$/,
    );
    expect(audit).toMatchObject({ pdfStatus: 'ready', pdfKey: puts[0] });
    expect(documents).toEqual([]);
  });

  it('refuses to store a page that rendered another document', async () => {
    const { prisma, documents, requestDocument } = fakePrisma();
    const { storage, puts } = fakeStorage();
    requestDocument('findings');
    browserState.renders = 'audit';
    await expect(
      runPdfJob({ auditId: 'a1', document: 'findings', prisma: prisma as never, env, storage }),
    ).rejects.toThrow(/expected "findings"/);
    expect(puts).toEqual([]);
    expect(documents).toEqual([expect.objectContaining({ type: 'findings', status: 'failed' })]);
  });

  it('accepts an unmarked page for the full report only', async () => {
    browserState.renders = null;
    const full = fakePrisma();
    const fullStorage = fakeStorage();
    await runPdfJob({
      auditId: 'a1',
      prisma: full.prisma as never,
      env,
      storage: fullStorage.storage,
    });
    expect(full.audit).toMatchObject({ pdfStatus: 'ready' });
    expect(fullStorage.puts).toHaveLength(1);

    const companion = fakePrisma();
    const companionStorage = fakeStorage();
    companion.requestDocument('roadmap');
    await expect(
      runPdfJob({
        auditId: 'a1',
        document: 'roadmap',
        prisma: companion.prisma as never,
        env,
        storage: companionStorage.storage,
      }),
    ).rejects.toThrow(/rendered "audit", expected "roadmap"/);
    expect(companionStorage.puts).toEqual([]);
  });

  it('maps every document to its print path', () => {
    expect(printPath('audit')).toBe('print');
    expect(printPath('technical')).toBe('print/technical');
  });
});

describe('PDF job: a render the merchant superseded is never marked ready', () => {
  it('records a render for the request it was queued with', async () => {
    const full = fakePrisma();
    await runPdfJob({
      auditId: 'a1',
      requestedAt: REQUESTED,
      prisma: full.prisma as never,
      env,
      storage: fakeStorage().storage,
    });
    expect(full.audit).toMatchObject({ pdfStatus: 'ready' });

    const companion = fakePrisma();
    companion.requestDocument('technical');
    await runPdfJob({
      auditId: 'a1',
      document: 'technical',
      requestedAt: REQUESTED,
      prisma: companion.prisma as never,
      env,
      storage: fakeStorage().storage,
    });
    expect(companion.documents).toEqual([
      expect.objectContaining({ type: 'technical', status: 'ready' }),
    ]);
  });

  it('skips a job whose request was withdrawn before it started: no browser, no file', async () => {
    const { prisma, audit, documents, changeMarket } = fakePrisma();
    const { storage, puts } = fakeStorage();
    changeMarket();
    await runPdfJob({
      auditId: 'a1',
      requestedAt: REQUESTED,
      prisma: prisma as never,
      env,
      storage,
    });
    await runPdfJob({
      auditId: 'a1',
      document: 'roadmap',
      requestedAt: REQUESTED,
      prisma: prisma as never,
      env,
      storage,
    });
    expect(browserState.visited).toEqual([]);
    expect(puts).toEqual([]);
    expect(audit).toEqual({ pdfStatus: null, pdfKey: null, pdfUrl: null });
    expect(documents).toEqual([]);
  });

  it.each(['audit', 'roadmap'] as const)(
    'a %s job for the previous market that finishes after the change is not stored or marked ready',
    async (document) => {
      const { prisma, audit, documents, requestDocument, changeMarket } = fakePrisma();
      const { storage, puts } = fakeStorage();
      if (document !== 'audit') requestDocument(document);
      // The merchant reruns the audit with another market while this page renders.
      browserState.onGoto = changeMarket;
      await runPdfJob({
        auditId: 'a1',
        document,
        requestedAt: REQUESTED,
        prisma: prisma as never,
        env,
        storage,
      });
      expect(browserState.visited).toHaveLength(1);
      expect(puts).toEqual([]);
      expect(audit).toEqual({ pdfStatus: null, pdfKey: null, pdfUrl: null });
      expect(documents).toEqual([]);
    },
  );

  it('a change that lands during the upload leaves the file unlinked and the row not ready', async () => {
    const { prisma, audit, changeMarket } = fakePrisma();
    const { storage, puts } = fakeStorage(changeMarket);
    await runPdfJob({
      auditId: 'a1',
      requestedAt: REQUESTED,
      prisma: prisma as never,
      env,
      storage,
    });
    expect(puts).toHaveLength(1);
    expect(audit).toEqual({ pdfStatus: null, pdfKey: null, pdfUrl: null });
  });

  it('a render that fails after the change does not mark the withdrawn row failed', async () => {
    const { prisma, audit, documents, requestDocument, changeMarket } = fakePrisma();
    requestDocument('findings');
    browserState.onGoto = changeMarket;
    browserState.renders = 'audit';
    await expect(
      runPdfJob({
        auditId: 'a1',
        document: 'findings',
        requestedAt: REQUESTED,
        prisma: prisma as never,
        env,
        storage: fakeStorage().storage,
      }),
    ).rejects.toThrow(/expected "findings"/);
    expect(documents).toEqual([]);
    expect(audit).toEqual({ pdfStatus: null, pdfKey: null, pdfUrl: null });
  });

  it('an older job is skipped once a newer request replaced it; the newer one is recorded', async () => {
    const newer = new Date('2026-10-30T09:00:00Z');
    const { prisma, documents, requestDocument } = fakePrisma();
    const { storage, puts } = fakeStorage();
    requestDocument('experiments', newer);
    const job = (requestedAt: Date) =>
      runPdfJob({
        auditId: 'a1',
        document: 'experiments',
        requestedAt,
        prisma: prisma as never,
        env,
        storage,
      });
    await job(REQUESTED);
    expect(puts).toEqual([]);
    expect(documents).toEqual([expect.objectContaining({ status: 'queued', requestedAt: newer })]);
    await job(newer);
    expect(puts).toHaveLength(1);
    expect(documents).toEqual([expect.objectContaining({ status: 'ready', storageKey: puts[0] })]);
  });

  it('a job from an older web release answers the request its row holds when it starts', async () => {
    const { prisma, audit, documents, changeMarket } = fakePrisma();
    const { storage, puts } = fakeStorage();
    browserState.onGoto = changeMarket;
    await runPdfJob({ auditId: 'a1', prisma: prisma as never, env, storage });
    expect(puts).toEqual([]);
    expect(audit).toEqual({ pdfStatus: null, pdfKey: null, pdfUrl: null });
    // A companion with no row (its request withdrawn) is not rendered at all.
    browserState.onGoto = undefined;
    await runPdfJob({ auditId: 'a1', document: 'roadmap', prisma: prisma as never, env, storage });
    expect(browserState.visited).toHaveLength(1);
    expect(documents).toEqual([]);
  });
});

function capture(over: Partial<PageCapture['dom']> = {}, pageType = 'home'): PageCapture {
  return {
    pageType,
    device: 'desktop',
    dom: {
      url: 'https://northwind.example/',
      meta: { 'og:site_name': 'Northwind Supply' },
      jsonLd: [],
      html: '<header><img class="site-logo" src="/files/logo.png"></header>',
      ...over,
    },
  } as unknown as PageCapture;
}

const log = pino({ level: 'silent' });

describe('brand capture', () => {
  it('reads the name, fetches the logo through the audit browser and stores a copy', async () => {
    const { storage, puts } = fakeStorage();
    const fetched: string[] = [];
    const brand = await captureBrand({
      auditId: 'a1',
      captures: [capture()],
      storage,
      log,
      now: () => new Date('2026-10-30T08:01:00Z'),
      fetchImage: async (url) => {
        fetched.push(url);
        return { contentType: 'image/png', bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]) };
      },
    });
    expect(fetched).toEqual(['https://northwind.example/files/logo.png']);
    expect(puts[0]).toMatch(/^audits\/a1\/brand-logo-[A-Za-z0-9_-]{16}\.png$/);
    expect(brand).toEqual({
      name: 'Northwind Supply',
      nameSource: 'site_name',
      logoSourceUrl: 'https://northwind.example/files/logo.png',
      logo: { key: puts[0], contentType: 'image/png', bytes: 4 },
      capturedAt: '2026-10-30T08:01:00.000Z',
    });
  });

  it('keeps the name but stores no logo when the file is not an embeddable image', async () => {
    const { storage, puts } = fakeStorage();
    const brand = await captureBrand({
      auditId: 'a1',
      captures: [capture()],
      storage,
      log,
      fetchImage: async () => ({ contentType: 'text/html', bytes: Buffer.from('<html>') }),
    });
    expect(puts).toEqual([]);
    expect(brand?.name).toBe('Northwind Supply');
    expect(brand?.logo).toBeNull();
  });

  describe('an SVG logo', () => {
    const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"/>');
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const svgCapture = () =>
      capture({ html: '<header><img class="site-logo" src="/files/logo.svg"></header>' });
    const fetchSvg = async () => ({ contentType: 'image/svg+xml; charset=utf-8', bytes: SVG });

    it('is stored as the PNG drawn from it, never as SVG', async () => {
      const { storage, puts, types } = fakeStorage();
      const drawn: Buffer[] = [];
      const brand = await captureBrand({
        auditId: 'a1',
        captures: [svgCapture()],
        storage,
        log,
        fetchImage: fetchSvg,
        svgToPng: async (svg) => {
          drawn.push(svg);
          return PNG;
        },
      });
      expect(drawn).toEqual([SVG]);
      expect(puts).toHaveLength(1);
      expect(puts[0]).toMatch(/^audits\/a1\/brand-logo-[A-Za-z0-9_-]{16}\.png$/);
      expect(types).toEqual(['image/png']);
      expect(brand?.logo).toEqual({ key: puts[0], contentType: 'image/png', bytes: PNG.length });
      expect(brand?.logoSourceUrl).toBe('https://northwind.example/files/logo.svg');
    });

    it('gives a name-only cover when it cannot be drawn, and stores nothing', async () => {
      const { storage, puts } = fakeStorage();
      const brand = await captureBrand({
        auditId: 'a1',
        captures: [svgCapture()],
        storage,
        log,
        fetchImage: fetchSvg,
        svgToPng: async () => null,
      });
      expect(puts).toEqual([]);
      expect(brand?.name).toBe('Northwind Supply');
      expect(brand?.logo).toBeNull();
    });

    it('is not stored when there is no way to draw it', async () => {
      const { storage, puts } = fakeStorage();
      const brand = await captureBrand({
        auditId: 'a1',
        captures: [svgCapture()],
        storage,
        log,
        fetchImage: fetchSvg,
      });
      expect(puts).toEqual([]);
      expect(brand?.logo).toBeNull();
    });

    it('is not stored when the drawn PNG is over the size limit', async () => {
      const { storage, puts } = fakeStorage();
      const brand = await captureBrand({
        auditId: 'a1',
        captures: [svgCapture()],
        storage,
        log,
        fetchImage: fetchSvg,
        svgToPng: async () => Buffer.alloc(BRAND_LOGO_MAX_BYTES + 1),
      });
      expect(puts).toEqual([]);
      expect(brand?.logo).toBeNull();
    });
  });

  it('never fails the audit when the logo fetch throws', async () => {
    const { storage } = fakeStorage();
    const brand = await captureBrand({
      auditId: 'a1',
      captures: [capture()],
      storage,
      log,
      fetchImage: async () => {
        throw new Error('blocked');
      },
    });
    expect(brand?.logo).toBeNull();
  });

  it('records nothing for a store that declares no brand', async () => {
    const { storage } = fakeStorage();
    const brand = await captureBrand({
      auditId: 'a1',
      captures: [capture({ meta: {}, html: '<p>no logo</p>' })],
      storage,
      log,
      fetchImage: async () => null,
    });
    expect(brand).toBeNull();
  });

  it('reads the brand from the home page when there is one', () => {
    const home = capture({}, 'home');
    expect(brandPage([capture({}, 'product'), home])).toBe(home);
  });
});
