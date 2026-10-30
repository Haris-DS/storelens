import type { Metadata } from 'next';
import { Container } from '@storelens/ui';

export const metadata: Metadata = { title: 'Report', robots: { index: false } };

/** Report page — built in the next commit (plan step 15). */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Container className="py-12">
      <h1 className="text-2xl font-semibold">Report</h1>
      <p className="mt-2 text-muted-foreground">
        Audit {id} — the report view is coming in the next step.
      </p>
    </Container>
  );
}
