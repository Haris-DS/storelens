import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, FlaskConical } from 'lucide-react';
import { Container } from '@storelens/ui';
import { ReportView } from '@/components/report/report-view';
import { loadDemoReport } from '@/lib/demo-report';

export const metadata: Metadata = {
  title: 'Live demo',
  description:
    'Explore a full StoreLens audit — scores, prioritized issues, CRO, analytics, performance, SEO and audience insights — on a sample store.',
};

/** Interactive live demo: the real report dashboard, fed with a labelled sample audit. */
export default function DemoPage() {
  const { data, insights } = loadDemoReport();
  return (
    <>
      <div className="border-b border-warning/30 bg-warning/10">
        <Container className="flex max-w-7xl flex-col gap-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" aria-hidden />
            <span>
              <span className="font-semibold">Live demo.</span> A sample audit of a fictional store
              — the findings and numbers are illustrative, not a real website. Everything is
              interactive.
            </span>
          </p>
          <Link
            href="/#audit"
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-foreground px-3 py-1.5 text-sm font-medium text-background hover:opacity-90 sm:self-auto"
          >
            Audit your store <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </Container>
      </div>
      <Container className="max-w-7xl py-8 sm:py-10">
        <ReportView data={data} insights={insights} demo />
      </Container>
    </>
  );
}
