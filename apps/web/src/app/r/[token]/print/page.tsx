import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AutoPrint } from '@/components/report/auto-print';
import { PrintReport } from '@/components/report/print/print-report';
import { REPORT_TITLE } from '@/lib/print-report';
import { loadPrintData, printTitle } from './print-data';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const loaded = await loadPrintData(token);
  return {
    title: { absolute: loaded ? printTitle(loaded.data, 'audit') : REPORT_TITLE },
    robots: { index: false, follow: false },
  };
}

/**
 * Print layout of the full report (CRO & Sales Growth Intelligence Audit), rendered by the
 * worker's PDF job with Playwright `page.pdf()` (plan ADR table) and by the browser's "Save as
 * PDF" (`?download=1`). The companion documents are at `/print/<type>`. A4 pages, light theme,
 * no interactive chrome. Page size, margins, running header and page numbers come from the
 * stylesheet.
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
  const loaded = await loadPrintData(token);
  if (!loaded) notFound();
  const { data, insights, logoSrc } = loaded;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');
  return (
    <>
      {download === '1' ? <AutoPrint /> : null}
      <PrintReport
        data={data}
        insights={insights}
        logoSrc={logoSrc}
        shareUrl={`${appUrl}/r/${data.audit.shareToken ?? token}`}
      />
    </>
  );
}
