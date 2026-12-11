import { cache } from 'react';
import { REPORT_DOCUMENT_TITLES, type ReportDocument } from '@storelens/shared';
import { loadCaptureInsights } from '@/lib/audience';
import { formatReportDate } from '@/lib/print-report';
import { loadReport } from '@/lib/report';
import { loadBrandLogo } from '@/lib/report-logo';

/**
 * What every print page of the report pack needs, loaded once per request (metadata and page
 * share it): the report as a share-link viewer sees it, capture insights and the cover logo.
 */
export const loadPrintData = cache(async (token: string) => {
  const data = await loadReport({ shareToken: token });
  if (!data || data.audit.status !== 'done') return null;
  const [insights, logoSrc] = await Promise.all([
    loadCaptureInsights(data.audit.id),
    loadBrandLogo(data.brand.logoKey, data.audit.id),
  ]);
  return { data, insights, logoSrc };
});

/**
 * Document title (PDF metadata, and the browser's "Save as PDF" file name): store, document
 * and report date, e.g. "Northwind Supply – Audit Findings – 10 December 2026".
 */
export function printTitle(
  data: NonNullable<Awaited<ReturnType<typeof loadPrintData>>>['data'],
  document: ReportDocument,
): string {
  const date = formatReportDate(data.audit.finishedAt ?? data.audit.createdAt);
  return `${data.brand.name} – ${REPORT_DOCUMENT_TITLES[document]} – ${date}`;
}
