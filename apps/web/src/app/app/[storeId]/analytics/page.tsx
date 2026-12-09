import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  parseRangeQuery,
  type BreakdownRow,
  type ProductRow,
} from '@storelens/analytics';
import {
  ChartCard,
  DataTable,
  FunnelChart,
  KpiCard,
  RankedBars,
  TrendChart,
  type DataTableColumn,
} from '@storelens/ui';
import { DashboardHeader } from '@/components/app/page-header';
import { RangePicker } from '@/components/app/range-picker';
import { getAnalytics, loadDashboardStore } from '@/lib/analytics';
import { isEnabled } from '@/lib/features';

export const metadata: Metadata = { title: 'Analytics' };
export const dynamic = 'force-dynamic';

type Search = Promise<Record<string, string | string[] | undefined>>;

function breakdownColumns(currency: string, first: string): DataTableColumn<BreakdownRow>[] {
  return [
    {
      key: 'label',
      header: first,
      render: (r) => (
        <span className="block max-w-[260px] truncate" title={r.label}>
          {r.label}
        </span>
      ),
    },
    {
      key: 'sessions',
      header: 'Sessions',
      align: 'right',
      render: (r) => formatNumber(r.sessions),
    },
    { key: 'share', header: 'Share', align: 'right', render: (r) => formatPercent(r.share, 0) },
    { key: 'cvr', header: 'CVR', align: 'right', render: (r) => formatPercent(r.cvr) },
    { key: 'aov', header: 'AOV', align: 'right', render: (r) => formatCurrency(r.aov, currency) },
    {
      key: 'revenue',
      header: 'Revenue',
      align: 'right',
      render: (r) => formatCurrency(r.revenue, currency, true),
    },
  ];
}

/** Highlight rows with real traffic that convert far above/below the site average. */
function cvrHighlight(siteCvr: number) {
  return (r: BreakdownRow): 'good' | 'bad' | null => {
    if (r.share < 0.05 || siteCvr === 0) return null;
    if (r.cvr >= siteCvr * 1.3) return 'good';
    if (r.cvr <= siteCvr * 0.7) return 'bad';
    return null;
  };
}

export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Search;
}) {
  if (!isEnabled('analytics')) notFound();
  const { storeId } = await params;
  const lookup = await loadDashboardStore(storeId);
  if (!lookup.ok) notFound();
  const query = parseRangeQuery(await searchParams);
  const s = getAnalytics(lookup.store, query);
  const c = s.currency;
  const site = s.totals.conversionRate;

  const productColumns: DataTableColumn<ProductRow>[] = [
    { key: 'name', header: 'Product', render: (r) => r.name },
    { key: 'views', header: 'Views', align: 'right', render: (r) => formatNumber(r.views) },
    {
      key: 'atc',
      header: 'Add-to-cart',
      align: 'right',
      render: (r) => formatPercent(r.addToCartRate, 1),
    },
    { key: 'cvr', header: 'View → buy', align: 'right', render: (r) => formatPercent(r.cvr) },
    { key: 'units', header: 'Units', align: 'right', render: (r) => formatNumber(r.purchases) },
    {
      key: 'revenue',
      header: 'Revenue',
      align: 'right',
      render: (r) => formatCurrency(r.revenue, c, true),
    },
  ];

  const deviceColumns: DataTableColumn<BreakdownRow>[] = [
    { key: 'label', header: 'Device', render: (r) => r.label },
    { key: 'share', header: 'Sessions', align: 'right', render: (r) => formatPercent(r.share, 0) },
    { key: 'cvr', header: 'CVR', align: 'right', render: (r) => formatPercent(r.cvr) },
    { key: 'aov', header: 'AOV', align: 'right', render: (r) => formatCurrency(r.aov, c) },
    {
      key: 'bounce',
      header: 'Bounce',
      align: 'right',
      render: (r) => (r.bounceRate == null ? '—' : formatPercent(r.bounceRate, 0)),
    },
  ];

  return (
    <>
      <DashboardHeader
        title="Analytics"
        description="Traffic, conversion and revenue — with a takeaway under every chart."
        source={s.source}
        range={s.range}
        compareRange={s.compareRange}
        controls={<RangePicker preset={query.preset} range={query.range} compare={query.compare} />}
      />

      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {s.kpis.map((k) => (
          <KpiCard key={k.key} kpi={k} currency={c} />
        ))}
      </section>

      <div className="mt-6 grid gap-6">
        <ChartCard title="Sessions" insight={s.insights.sessions}>
          <TrendChart
            data={s.series}
            metric="sessions"
            format="number"
            currency={c}
            label="Sessions"
            showCompare={query.compare}
          />
        </ChartCard>
        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCard title="Revenue" insight={s.insights.revenue}>
            <TrendChart
              data={s.series}
              metric="revenue"
              format="currency"
              currency={c}
              label="Revenue"
              showCompare={query.compare}
            />
          </ChartCard>
          <ChartCard title="Conversion rate" insight={s.insights.conversionRate}>
            <TrendChart
              data={s.series}
              metric="conversionRate"
              format="percent"
              currency={c}
              label="Conversion rate"
              showCompare={query.compare}
            />
          </ChartCard>
        </div>

        {/* Stacked: the Devices card holds a 5-column table that a half-width card cuts off. */}
        <div className="grid gap-6">
          <ChartCard
            title="Purchase funnel"
            description="Share of sessions reaching each step"
            insight={s.insights.funnel}
          >
            <FunnelChart steps={s.funnel} />
          </ChartCard>
          <ChartCard title="Devices" insight={s.insights.devices}>
            <RankedBars
              data={s.devices.map((d) => ({
                key: d.key,
                label: d.label,
                value: d.cvr,
                detail: `${formatPercent(d.share, 0)} of sessions · AOV ${formatCurrency(d.aov, c)}`,
              }))}
              format="percent"
              currency={c}
              measure="Conversion rate"
            />
            <div className="mt-4">
              <DataTable columns={deviceColumns} rows={s.devices} rowKey={(r) => r.key} />
            </div>
          </ChartCard>
        </div>

        <ChartCard title="Top landing pages" insight={s.insights.landingPages}>
          <DataTable
            columns={breakdownColumns(c, 'Landing page')}
            rows={s.landingPages}
            rowKey={(r) => r.key}
            highlight={cvrHighlight(site)}
          />
        </ChartCard>

        {/* Tables stay full width: in a half-width card a 5-6 column table was cut mid-value. */}
        <div className="grid gap-6">
          <ChartCard title="Top products" insight={s.insights.products}>
            <DataTable columns={productColumns} rows={s.products} rowKey={(r) => r.key} />
          </ChartCard>
          <ChartCard title="Traffic channels" insight={s.insights.channels}>
            <DataTable
              columns={breakdownColumns(c, 'Channel')}
              rows={s.channels}
              rowKey={(r) => r.key}
              highlight={cvrHighlight(site)}
            />
          </ChartCard>
        </div>
      </div>
    </>
  );
}
