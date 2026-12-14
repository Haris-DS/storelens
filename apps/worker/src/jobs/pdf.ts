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
  /**
   * The request this render answers: the `requestedAt` the web app stamped on the document's row
   * when it queued the job. The job records a state only while the row still holds it, so a
   * render the merchant superseded (a market change withdraws it) is never marked ready. Jobs
   * from older web releases carry none and answer the request the row holds when they start.
   */
  requestedAt?: Date;
  prisma: PrismaClient;
  env: Env;
  storage?: Storage;
}

type PdfState = 'rendering' | 'failed' | { key: string; url: string };

/** Print page of a document: the full report at `/print`, companions at `/print/<type>`. */
export function printPath(document: ReportDocument): string {
  return document === 'audit' ? 'print' : `print/${document}`;
}

/** The request a render answers: the document row's `requestedAt` (null when none is set). */
type Claim = Date | null;

/** The request the document's row holds now; undefined when it has no row (none requested). */
async function currentClaim(
  prisma: PrismaClient,
  auditId: string,
  document: ReportDocument,
): Promise<Claim | undefined> {
  if (document === 'audit') {
    const row = await prisma.audit.findUnique({
      where: { id: auditId },
      select: { pdfRequestedAt: true },
    });
    return row ? row.pdfRequestedAt : undefined;
  }
  const row = await prisma.auditDocument.findUnique({
    where: { auditId_type: { auditId, type: document } },
    select: { requestedAt: true },
  });
  return row ? row.requestedAt : undefined;
}

const sameClaim = (a: Claim | undefined, b: Claim) =>
  a === undefined ? false : (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * Records a render's state where that document lives: the full report on the Audit row (as
 * before the report pack), each companion in its own `AuditDocument` row (one per type). Only
 * while that row still holds the render's request: returns false, and writes nothing, once the
 * request was withdrawn (market change) or replaced by a newer one.
 */
async function setState(
  prisma: PrismaClient,
  auditId: string,
  document: ReportDocument,
  claim: Claim,
  state: PdfState,
): Promise<boolean> {
  if (document === 'audit') {
    const res = await prisma.audit.updateMany({
      where: { id: auditId, pdfRequestedAt: claim },
      data:
        typeof state === 'string'
          ? { pdfStatus: state }
          : { pdfStatus: 'ready', pdfKey: state.key, pdfUrl: state.url },
    });
    return res.count > 0;
  }
  const type: CompanionDocument = document;
  const data =
    typeof state === 'string'
      ? { status: state }
      : { status: 'ready' as const, storageKey: state.key, url: state.url, renderedAt: new Date() };
  const res = await prisma.auditDocument.updateMany({
    where: { auditId, type, requestedAt: claim },
    data,
  });
  return res.count > 0;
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
  const claim = input.requestedAt ?? (await currentClaim(input.prisma, audit.id, document));
  if (claim === undefined) {
    log.info('no render requested for this document; skipped');
    return;
  }
  if (audit.status !== 'done') {
    await setState(input.prisma, audit.id, document, claim, 'failed');
    log.warn({ status: audit.status }, 'audit not done; cannot render PDF');
    return;
  }

  if (!(await setState(input.prisma, audit.id, document, claim, 'rendering'))) {
    log.info('render request withdrawn or replaced before it started; skipped');
    return;
  }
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
    // The report may have changed while it rendered (the merchant picked another market, which
    // withdraws this request): such a render is neither stored nor recorded.
    if (!sameClaim(await currentClaim(input.prisma, audit.id, document), claim)) {
      log.info('render request withdrawn while rendering; not stored');
      return;
    }
    const stored = await storage.put(auditDocumentKey(audit.id, fileName), pdf, 'application/pdf');
    if (!(await setState(input.prisma, audit.id, document, claim, stored))) {
      // Withdrawn between the check and the upload: the file stays unlinked and is removed with
      // the audit's other files.
      log.info({ key: stored.key }, 'render request withdrawn while storing; not recorded');
      return;
    }
    log.info({ bytes: pdf.byteLength, url: stored.url }, 'pdf rendered');
  } catch (error) {
    await setState(input.prisma, audit.id, document, claim, 'failed').catch(() => undefined);
    log.error({ err: error }, 'pdf render failed');
    throw error;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
