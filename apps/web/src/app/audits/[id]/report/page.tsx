import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Container } from '@storelens/ui';
import { ReportView } from '@/components/report/report-view';
import { aiConfigured } from '@/lib/ai/provider';
import { loadCaptureInsights } from '@/lib/audience';
import { loadReport } from '@/lib/report';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const data = await loadReport({ auditId: id });
  return { title: data ? `Report · ${data.store.domain}` : 'Report', robots: { index: false } };
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadReport({ auditId: id });
  if (!data) notFound();
  if (data.audit.status !== 'done') redirect(`/audits/${id}`);
  const insights = await loadCaptureInsights(id);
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
