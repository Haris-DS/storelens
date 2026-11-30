import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { parseRangeQuery } from '@storelens/analytics';
import {
  ChartCard,
  FunnelChart,
  InsightLine,
  KpiCard,
  ScoreRing,
  buttonVariants,
} from '@storelens/ui';
import { DashboardHeader } from '@/components/app/page-header';
import { getAnalytics, getDemographics, loadDashboardStore } from '@/lib/analytics';
import { isEnabled } from '@/lib/features';

export const metadata: Metadata = { title: 'Overview' };
export const dynamic = 'force-dynamic';

const OVERVIEW_KPIS = ['sessions', 'conversionRate', 'aov', 'revenue'] as const;

/** Overview: headline KPIs (last 28 days), latest audit score, top takeaways. */
export default async function OverviewPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const lookup = await loadDashboardStore(storeId);
  if (!lookup.ok) notFound();
  const { store } = lookup;
  const base = `/app/${store.id}`;
  const query = parseRangeQuery({});
  const analytics = isEnabled('analytics') ? getAnalytics(store, query) : null;
  const demographics = isEnabled('demographics') ? getDemographics(store, query) : null;

  return (
    <>
      <DashboardHeader
        title={store.isDemo ? 'Sample store overview' : `${store.domain}`}
        description="The last 28 days at a glance, your latest audit, and what to look at first."
        source={analytics?.source}
        range={analytics?.range}
        compareRange={analytics?.compareRange}
      />

      {analytics ? (
        <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {analytics.kpis
            .filter((k) => (OVERVIEW_KPIS as readonly string[]).includes(k.key))
            .map((k) => (
              <KpiCard key={k.key} kpi={k} currency={analytics.currency} />
            ))}
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <ChartCard title="Theme audit">
          {store.latestAudit?.overallScore != null ? (
            <div className="flex items-center gap-5">
              <ScoreRing score={store.latestAudit.overallScore} />
              <div className="space-y-2 text-sm">
                <p>
                  Latest conversion audit score:{' '}
                  <span className="font-semibold">{store.latestAudit.overallScore}/100</span>.
                </p>
                <Link
                  href={`/audits/${store.latestAudit.id}/report`}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  Open report <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                {store.isDemo
                  ? 'The sample store has no audit. Run the free audit on your own store to see its score, evidence and fixes here.'
                  : 'No finished audit yet for this store.'}
              </p>
              <Link href="/" className={buttonVariants({ size: 'sm' })}>
                Run a free audit <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          )}
        </ChartCard>

        {analytics ? (
          <ChartCard title="Purchase funnel" insight={analytics.insights.funnel}>
            <FunnelChart steps={analytics.funnel} />
          </ChartCard>
        ) : null}
      </div>

      {analytics || demographics ? (
        <ChartCard title="Top takeaways" className="mt-6">
          <div className="space-y-1">
            {analytics ? <InsightLine>{analytics.insights.revenue}</InsightLine> : null}
            {analytics ? <InsightLine>{analytics.insights.devices}</InsightLine> : null}
            {demographics?.weakest ? (
              <InsightLine>{demographics.weakest.recommendation}</InsightLine>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {analytics ? (
              <Link
                href={`${base}/analytics`}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Analytics <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : null}
            {demographics ? (
              <Link
                href={`${base}/demographics`}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Demographics <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : null}
          </div>
        </ChartCard>
      ) : null}
    </>
  );
}
