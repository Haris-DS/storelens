import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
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
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const access = await reportAccess('auditId', id);
  return { title: access ? `Report · ${access.domain}` : 'Report', robots: { index: false } };
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Access is checked before anything streams, so unknown or private reports get a real 404.
  const access = await reportAccess('auditId', id);
  if (!access) notFound();
  if (access.status !== 'done') redirect(`/audits/${id}`);
  return (
    <Suspense fallback={<PageLoading />}>
      <Report auditId={id} />
    </Suspense>
  );
}

async function Report({ auditId }: { auditId: string }) {
  const data = await loadReport({ auditId });
  if (!data) notFound();
  const insights = await loadCaptureInsights(auditId);
  return (
    <Container className="max-w-7xl py-8 sm:py-10">
      <ReportView
        data={data}
        insights={insights}
        aiTarget={aiConfigured() ? { auditId: data.audit.id } : undefined}
      />
    </Container>
  );
}
