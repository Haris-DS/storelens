import { chromium } from 'playwright';
import type { PrismaClient } from '@storelens/db';
import { browserLaunchOptions } from '../browser/launch-options';
import type { Env } from '../env';
import { auditLogger } from '../logger';
import { auditAssetKey, createStorage, type Storage } from '../services/storage';

export interface RunPdfJobInput {
  auditId: string;
  prisma: PrismaClient;
  env: Env;
  storage?: Storage;
}

/**
 * Render the report's print layout (`/r/<shareToken>/print`) with Playwright `page.pdf()`
 * (PRD §2.1) and store it. The print page is public read-only via the share token, so the
 * worker needs no credentials; it waits for the page's `data-report-ready` marker.
 */
export async function runPdfJob(input: RunPdfJobInput): Promise<void> {
  const log = auditLogger(input.auditId, { job: 'pdf' });
  const audit = await input.prisma.audit.findUnique({
    where: { id: input.auditId },
    select: { id: true, shareToken: true, status: true },
  });
  if (!audit) {
    log.warn('audit not found');
    return;
  }
  if (audit.status !== 'done') {
    await input.prisma.audit.update({ where: { id: audit.id }, data: { pdfStatus: 'failed' } });
    log.warn({ status: audit.status }, 'audit not done; cannot render PDF');
    return;
  }

  await input.prisma.audit.update({ where: { id: audit.id }, data: { pdfStatus: 'rendering' } });
  const storage = input.storage ?? createStorage(input.env);
  const url = `${input.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/r/${audit.shareToken}/print`;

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
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '14mm', right: '12mm', bottom: '16mm', left: '12mm' },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;font-size:9px;color:#888;padding:0 12mm;display:flex;justify-content:space-between"><span>StoreLens conversion audit</span><span class="pageNumber"></span>/<span class="totalPages"></span></div>',
    });
    const stored = await storage.put(
      auditAssetKey(audit.id, 'pdf', 'report'),
      pdf,
      'application/pdf',
    );
    await input.prisma.audit.update({
      where: { id: audit.id },
      data: { pdfStatus: 'ready', pdfKey: stored.key, pdfUrl: stored.url },
    });
    log.info({ bytes: pdf.byteLength, url: stored.url }, 'pdf rendered');
  } catch (error) {
    await input.prisma.audit
      .update({ where: { id: audit.id }, data: { pdfStatus: 'failed' } })
      .catch(() => undefined);
    log.error({ err: error }, 'pdf render failed');
    throw error;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
