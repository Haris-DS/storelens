import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Container } from '@storelens/ui';
import { getAuditStatus } from '@/lib/audits';
import { AuditProgress } from '@/components/audit-progress';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Auditing your store', robots: { index: false } };

export default async function AuditProgressPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const status = await getAuditStatus(id);
  if (!status) notFound();
  return (
    <Container className="py-10 sm:py-14">
      <AuditProgress initial={status} />
    </Container>
  );
}
