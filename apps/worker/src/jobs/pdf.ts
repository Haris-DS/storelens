import { chromium } from 'playwright';
import type { PrismaClient } from '@storelens/db';
import {
  readStoreBrand,
  reportFileName,
  resolveStoreName,
  type CompanionDocument,
  type ReportDocument,
} from '@storelens/shared';
import { browserLaunchOptions } from '../browser/launch-options';
import type { Env } from '../env';
import { auditLogger } from '../logger';
import { auditDocumentKey, createStorage, type Storage } from '../services/storage';

export interface RunPdfJobInput {
  auditId: string;
  /** Document of the report pack to render (default: the full report). */
  document?: ReportDocument;
  prisma: PrismaClient;
  env: Env;
  storage?: Storage;
}

type PdfState = 'rendering' | 'failed' | { key: string; url: string };

/** Print page of a document: the full report at `/print`, companions at `/print/<type>`. */
export function printPath(document: ReportDocument): string {
  return document === 'audit' ? 'print' : `print/${document}`;
}

/**
 * Records a render's state where that document lives: the full report on the Audit row (as
 * before the report pack), each companion in its own `AuditDocument` row (one per type).
 */
async function setState(
  prisma: PrismaClient,
  auditId: string,
  document: ReportDocument,
  state: PdfState,
): Promise<void> {
  if (document === 'audit') {
    await prisma.audit.update({
      where: { id: auditId },
      data:
        typeof state === 'string'
          ? { pdfStatus: state }
          : { pdfStatus: 'ready', pdfKey: state.key, pdfUrl: state.url },
    });
    return;
  }
  const type: CompanionDocument = document;
  const data =
    typeof state === 'string'
      ? { status: state }
      : { status: 'ready' as const, storageKey: state.key, url: state.url, renderedAt: new Date() };
  await prisma.auditDocument.upsert({
    where: { auditId_type: { auditId, type } },
    create: { auditId, type, ...data },
    update: data,
  });
}

/**
 * Render one document of the report pack with Playwright `page.pdf()` (PRD §2.1) and store
 * it. The print pages are public read-only via the share token, so the worker needs no
 * credentials; it waits for the page's `data-report-ready` marker. The file is stored under
 * its download name (store, document, report date).
 */
export async function runPdfJob(input: RunPdfJobInput): Promise<void> {
  const document = input.document ?? 'audit';
  const log = auditLogger(input.auditId, { job: 'pdf', document });
  const audit = await input.prisma.audit.findUnique({
    where: { id: input.auditId },
    select: {
      id: true,
      shareToken: true,
      status: true,
      createdAt: true,
      finishedAt: true,
      brand: true,
      store: { select: { domain: true, brandName: true } },
    },
  });
  if (!audit) {
    log.warn('audit not found');
    return;
  }
  if (audit.status !== 'done') {
    await setState(input.prisma, audit.id, document, 'failed');
    log.warn({ status: audit.status }, 'audit not done; cannot render PDF');
    return;
  }

  await setState(input.prisma, audit.id, document, 'rendering');
  const storage = input.storage ?? createStorage(input.env);
  const base = input.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  const url = `${base}/r/${audit.shareToken}/${printPath(document)}`;
  const store = resolveStoreName({
    override: audit.store.brandName,
    brand: readStoreBrand(audit.brand),
    domain: audit.store.domain,
  });
  const fileName = reportFileName({
    storeName: store.name,
    domain: audit.store.domain,
    document,
    date: audit.finishedAt ?? audit.createdAt,
  });

  const browser = await chromium.launch(
    browserLaunchOptions({ sandbox: input.env.BROWSER_SANDBOX }),
  );
  try {
    const context = await browser.newContext({
      viewport: { width: 1240, height: 1754 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
    await page
      .waitForSelector('[data-report-ready="true"]', { timeout: 30_000 })
      .catch(() => undefined);
    // A print page for another document must never be stored under this one's type. A page
    // without the marker is the full report of a web release older than the pack (the worker
    // runs from main as soon as a change merges, the web app only once it is deployed), so it
    // is accepted for the full report and refused for every companion.
    const marker = await page
      .getAttribute('[data-report-ready="true"]', 'data-report-document')
      .catch(() => null);
    const rendered = marker ?? 'audit';
    if (rendered !== document)
      throw new Error(`print page rendered "${rendered}", expected "${document}"`);
    await page.emulateMedia({ media: 'print' });
    // Page size, margins, running header and "Page n of N" come from the print stylesheet's
    // @page rules (apps/web/src/components/report/print/print-report.css), so the PDF matches
    // the browser's own "Save as PDF". Tagged with an outline so readers can navigate sections.
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      tagged: true,
      outline: true,
    });
    const stored = await storage.put(auditDocumentKey(audit.id, fileName), pdf, 'application/pdf');
    await setState(input.prisma, audit.id, document, stored);
    log.info({ bytes: pdf.byteLength, url: stored.url }, 'pdf rendered');
  } catch (error) {
    await setState(input.prisma, audit.id, document, 'failed').catch(() => undefined);
    log.error({ err: error }, 'pdf render failed');
    throw error;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
