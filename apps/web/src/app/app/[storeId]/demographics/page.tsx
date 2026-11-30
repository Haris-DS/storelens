import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TrendingDown, TrendingUp } from 'lucide-react';
import {
  describeRelative,
  formatCurrency,
  formatNumber,
  formatPercent,
  parseRangeQuery,
  type BreakdownRow,
  type DemographicDimension,
  type DemographicsSnapshot,
  type SegmentCallout,
  type SegmentRow,
} from '@storelens/analytics';
import {
  Card,
  CardContent,
  ChartCard,
  DataTable,
  DonutChart,
  RankedBars,
  type DataTableColumn,
} from '@storelens/ui';
import { DashboardHeader } from '@/components/app/page-header';
import { RangePicker } from '@/components/app/range-picker';
import { getDemographics, loadDashboardStore } from '@/lib/analytics';
import { isEnabled } from '@/lib/features';

export const metadata: Metadata = { title: 'Demographics' };
export const dynamic = 'force-dynamic';

/** Share-of-sessions bars with CVR/AOV in the tooltip. */
function ShareBars({
  rows,
  currency,
  limit = 8,
}: {
  rows: BreakdownRow[];
  currency: string;
  limit?: number;
}) {
  return (
    <RankedBars
      data={rows.slice(0, limit).map((r) => ({
        key: r.key,
        label: r.label,
        value: r.share,
        detail: `CVR ${formatPercent(r.cvr)} · AOV ${formatCurrency(r.aov, currency)} · ${formatNumber(r.sessions)} sessions`,
      }))}
      format="percent"
      currency={currency}
      measure="Share of sessions"
    />
  );
}

function Unavailable({ what }: { what: string }) {
  return (
    <p className="py-6 text-center text-sm text-muted-foreground">
      {what} needs Google signals enabled in GA4 and enough traffic to pass Google’s privacy
      thresholds. Not available for this property.
    </p>
  );
}

function Callout({ callout, currency }: { callout: SegmentCallout; currency: string }) {
  const best = callout.kind === 'best';
  const Icon = best ? TrendingUp : TrendingDown;
  const s = callout.segment;
  return (
    <Card className={best ? 'border-success/40' : 'border-destructive/40'}>
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Icon
            className={best ? 'h-4 w-4 text-success' : 'h-4 w-4 text-destructive'}
            aria-hidden
          />
          {best ? 'Best segment' : 'Weakest segment'}
        </div>
        <div className="mt-2 text-lg font-semibold">{s.label}</div>
        <div className="mt-1 text-sm tabular-nums text-muted-foreground">
          CVR {formatPercent(s.cvr)} ({describeRelative(s.cvrVsAverage)} average) · AOV{' '}
          {formatCurrency(s.aov, currency)} · {formatPercent(s.share, 0)} of sessions
        </div>
        <p className="mt-3 text-sm">{callout.recommendation}</p>
      </CardContent>
    </Card>
  );
}

function dimensionCard(
  d: DemographicsSnapshot,
  dim: DemographicDimension,
  title: string,
  kind: 'bars' | 'donut' = 'bars',
) {
  const rows = d.dimensions[dim];
  if (!rows) return null;
  return (
    <ChartCard title={title} insight={d.insights[dim]}>
      {kind === 'donut' ? (
        <DonutChart
          data={rows.map((r) => ({ key: r.key, label: r.label, value: r.sessions }))}
          measure="Sessions"
        />
      ) : (
        <ShareBars rows={rows} currency={d.currency} />
      )}
    </ChartCard>
  );
}

export default async function DemographicsPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isEnabled('demographics')) notFound();
  const { storeId } = await params;
  const lookup = await loadDashboardStore(storeId);
  if (!lookup.ok) notFound();
  const query = parseRangeQuery(await searchParams);
  const d = getDemographics(lookup.store, query);
  const c = d.currency;

  const segmentColumns: DataTableColumn<SegmentRow>[] = [
    { key: 'label', header: 'Segment', render: (r) => r.label },
    {
      key: 'sessions',
      header: 'Sessions',
      align: 'right',
      render: (r) => formatNumber(r.sessions),
    },
    { key: 'cvr', header: 'CVR', align: 'right', render: (r) => formatPercent(r.cvr) },
    {
      key: 'vs',
      header: 'vs avg',
      align: 'right',
      render: (r) =>
        `${r.cvrVsAverage >= 0 ? '+' : '−'}${Math.round(Math.abs(r.cvrVsAverage) * 100)}%`,
    },
    { key: 'aov', header: 'AOV', align: 'right', render: (r) => formatCurrency(r.aov, c) },
    {
      key: 'revenue',
      header: 'Revenue',
      align: 'right',
      render: (r) => formatCurrency(r.revenue, c, true),
    },
  ];

  return (
    <>
      <DashboardHeader
        title="Demographics"
        description="Who your visitors are, which audiences convert, and what to fix for the weakest one."
        source={d.source}
        range={d.range}
        controls={
          <RangePicker
            preset={query.preset}
            range={query.range}
            compare={false}
            showCompare={false}
          />
        }
      />

      {d.best || d.weakest ? (
        <section aria-label="Segment highlights" className="grid gap-4 md:grid-cols-2">
          {d.best ? <Callout callout={d.best} currency={c} /> : null}
          {d.weakest ? <Callout callout={d.weakest} currency={c} /> : null}
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        {d.availability.ageGender ? (
          <>
            {dimensionCard(d, 'age', 'Age')}
            {dimensionCard(d, 'gender', 'Gender', 'donut')}
          </>
        ) : (
          <ChartCard title="Age and gender">
            <Unavailable what="Age and gender reporting" />
          </ChartCard>
        )}
        {dimensionCard(d, 'country', 'Countries')}
        {dimensionCard(d, 'region', 'Regions')}
        {dimensionCard(d, 'city', 'Cities')}
        {dimensionCard(d, 'userType', 'New vs returning', 'donut')}
        {dimensionCard(d, 'device', 'Devices', 'donut')}
        {dimensionCard(d, 'browser', 'Browsers')}
        {dimensionCard(d, 'os', 'Operating systems')}
        {d.availability.interests ? (
          dimensionCard(d, 'interest', 'Interests (affinity)')
        ) : (
          <ChartCard title="Interests (affinity)">
            <Unavailable what="Interest reporting" />
          </ChartCard>
        )}
      </div>

      <div className="mt-6">
        <ChartCard
          title="Segments: device × age"
          description="Green = best converting, red = weakest (segments with at least 2% of sessions)."
          insight={d.insights.segments}
        >
          <DataTable
            columns={segmentColumns}
            rows={d.segments}
            rowKey={(r) => r.key}
            highlight={(r) =>
              r.key === d.best?.segment.key
                ? 'good'
                : r.key === d.weakest?.segment.key
                  ? 'bad'
                  : null
            }
          />
        </ChartCard>
      </div>
    </>
  );
}
