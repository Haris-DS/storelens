import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageCapture } from '@storelens/shared';
import type { Env } from '../../src/env';
import type { Storage } from '../../src/services/storage';

// Synthetic audit on a reserved host. Playwright is replaced by a fake browser whose print page
// reports the document it rendered, so the job's type handling is tested without Chromium.

const browserState = vi.hoisted(() => ({
  visited: [] as string[],
  /** Document the fake print page says it rendered (undefined = the type requested; null = a
   * page without the marker, as served by a web release older than the pack). */
  renders: undefined as string | null | undefined,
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

function fakePrisma() {
  const audit: Row = { pdfStatus: null, pdfKey: null, pdfUrl: null };
  const documents: Row[] = [];
  const prisma = {
    audit: {
      findUnique: async () => ({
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
      }),
      update: async ({ data }: { data: Row }) => Object.assign(audit, data),
    },
    auditDocument: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { auditId_type: { type: string } };
        create: Row;
        update: Row;
      }) => {
        const row = documents.find((d) => d.type === where.auditId_type.type);
        if (row) return Object.assign(row, update);
        documents.push({ ...create });
        return create;
      },
    },
  };
  return { prisma, audit, documents };
}

function fakeStorage() {
  const puts: string[] = [];
  const storage = {
    put: async (key: string) => {
      puts.push(key);
      return { key, url: `https://files.example/${key}` };
    },
  } as unknown as Storage;
  return { storage, puts };
}

const env = { NEXT_PUBLIC_APP_URL: 'https://app.example/', BROWSER_SANDBOX: true } as Env;

beforeEach(() => {
  browserState.visited = [];
  browserState.renders = undefined;
});

describe('PDF job: one stored file per document type', () => {
  it('renders each companion from its own print page into its own row', async () => {
    const { prisma, audit, documents } = fakePrisma();
    const { storage, puts } = fakeStorage();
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
    const { prisma, documents } = fakePrisma();
    const { storage, puts } = fakeStorage();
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
