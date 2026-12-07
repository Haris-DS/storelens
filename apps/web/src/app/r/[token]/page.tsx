import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Container } from '@storelens/ui';
import { PageLoading } from '@/components/page-loading';
import { ReportView } from '@/components/report/report-view';
import { aiConfigured } from '@/lib/ai/provider';
import { loadCaptureInsights } from '@/lib/audience';
import { loadReport, reportAccess } from '@/lib/report';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const access = await reportAccess('shareToken', token);
  return {
    title: access ? `Conversion audit · ${access.domain}` : 'Report',
    robots: { index: false, follow: false },
  };
}

/** Shareable read-only report (PRD §6): full report, no checklist, no re-run. */
export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Checked before anything streams, so unknown or unfinished reports get a real 404.
  const access = await reportAccess('shareToken', token);
  if (!access || access.status !== 'done') notFound();
  return (
    <Suspense fallback={<PageLoading />}>
      <SharedReport token={token} />
    </Suspense>
  );
}

async function SharedReport({ token }: { token: string }) {
  const data = await loadReport({ shareToken: token });
  if (!data || data.audit.status !== 'done') notFound();
  const insights = await loadCaptureInsights(data.audit.id);
  return (
    <Container className="max-w-7xl py-8 sm:py-10">
      <p className="mb-4 rounded-lg border border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
        Shared read-only report. Scores and findings reflect the store at the time of the audit.
      </p>
      <ReportView
        data={data}
        insights={insights}
        aiTarget={aiConfigured() ? { shareToken: token } : undefined}
      />
    </Container>
  );
}
