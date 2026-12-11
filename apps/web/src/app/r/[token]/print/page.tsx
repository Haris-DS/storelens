import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AutoPrint } from '@/components/report/auto-print';
import { PrintReport } from '@/components/report/print/print-report';
import { loadCaptureInsights } from '@/lib/audience';
import { REPORT_TITLE } from '@/lib/print-report';
import { loadReport } from '@/lib/report';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: REPORT_TITLE,
  robots: { index: false, follow: false },
};

/**
 * Print layout rendered by the worker's PDF job with Playwright `page.pdf()` (plan ADR table),
 * and by the browser's "Save as PDF" (`?download=1`). A4 pages, light theme, no interactive
 * chrome. Page size, margins, running header and page numbers come from the stylesheet.
 */
export default async function PrintReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ download?: string }>;
}) {
  const { token } = await params;
  const { download } = await searchParams;
  const data = await loadReport({ shareToken: token });
  if (!data || data.audit.status !== 'done') notFound();
  const insights = await loadCaptureInsights(data.audit.id);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');
  return (
    <>
      {download === '1' ? <AutoPrint /> : null}
      <PrintReport
        data={data}
        insights={insights}
        shareUrl={`${appUrl}/r/${data.audit.shareToken ?? token}`}
      />
    </>
  );
}
