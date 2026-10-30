import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Container } from '@storelens/ui';
import { ReportView } from '@/components/report/report-view';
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
  return (
    <Container className="py-8 sm:py-12">
      <ReportView data={data} />
    </Container>
  );
}
