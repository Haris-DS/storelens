import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isCompanionDocument } from '@storelens/shared';
import { AutoPrint } from '@/components/report/auto-print';
import { CompanionReport } from '@/components/report/print/print-pack';
import { loadPrintData, printTitle } from '../print-data';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string; document: string }>;
}): Promise<Metadata> {
  const { token, document } = await params;
  const loaded = isCompanionDocument(document) ? await loadPrintData(token) : null;
  return {
    title:
      loaded && isCompanionDocument(document)
        ? { absolute: printTitle(loaded.data, document) }
        : 'Report',
    robots: { index: false, follow: false },
  };
}

/**
 * Print layout of one companion document of the report pack (roadmap, findings, experiments,
 * technical). Same access as the full report's print page (the public share token); the worker
 * renders it with `page.pdf()` and stores it under that type only.
 */
export default async function CompanionPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string; document: string }>;
  searchParams: Promise<{ download?: string }>;
}) {
  const { token, document } = await params;
  const { download } = await searchParams;
  if (!isCompanionDocument(document)) notFound();
  const loaded = await loadPrintData(token);
  if (!loaded) notFound();
  return (
    <>
      {download === '1' ? <AutoPrint /> : null}
      <CompanionReport
        document={document}
        data={loaded.data}
        insights={loaded.insights}
        logoSrc={loaded.logoSrc}
      />
    </>
  );
}
