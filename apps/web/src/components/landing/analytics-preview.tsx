import { LineChart } from 'lucide-react';
import {
  buildAnalyticsSnapshot,
  demoAnalytics,
  formatCurrency,
  formatPercent,
  presetRange,
} from '@storelens/analytics';
import { FunnelChart, KpiCard } from '@storelens/ui';
import { RankedBars, TrendChart } from './lazy-charts';

const PANEL = 'rounded-2xl border border-border bg-card p-5 shadow-elevated';

/**
 * Landing section: what tracking the store looks like after the audit. Rendered from the
 * deterministic SAMPLE analytics provider (same charts the analytics dashboard uses) and
 * labelled as sample data.
 */
export function AnalyticsPreview() {
  const s = buildAnalyticsSnapshot(
    demoAnalytics({
      seed: 'harbor-and-pine',
      range: presetRange('28d'),
      compare: true,
      currency: 'USD',
    }),
  );
  const kpis = s.kpis.filter((k) =>
    ['sessions', 'conversionRate', 'aov', 'revenue'].includes(k.key),
  );
  return (
    <section id="analytics-preview" className="relative scroll-mt-16 py-10">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="eyebrow">Measure the impact</span>
            <h2 className="font-heading mt-4 text-4xl leading-[1.02] sm:text-5xl">
              From audit to growth, <span className="text-glow">on one screen</span>
            </h2>
            <p className="mt-3 text-muted-foreground">
              Coming soon: connect Shopify or GA4 to track conversion rate, funnel drop-off and
              device performance before and after each fix. The charts below use sample data to show
              what this will look like.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-warning/40 bg-warning/10 px-3 py-1 text-xs text-warning-foreground dark:text-warning">
            <LineChart className="h-3.5 w-3.5" aria-hidden /> Sample data · coming soon
          </span>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <KpiCard key={k.key} kpi={k} currency={s.currency} />
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className={PANEL}>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold">Conversion rate · last 28 days</h3>
              <span className="text-xs text-muted-foreground">vs previous period</span>
            </div>
            <TrendChart
              data={s.series}
              metric="conversionRate"
              format="percent"
              currency={s.currency}
              label="Conversion rate"
              showCompare
              height={220}
            />
            <p className="mt-3 text-sm text-muted-foreground">{s.insights.conversionRate}</p>
          </div>
          <div className={PANEL}>
            <h3 className="mb-3 text-sm font-semibold">Purchase funnel</h3>
            <FunnelChart steps={s.funnel} />
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className={PANEL}>
            <h3 className="mb-3 text-sm font-semibold">Conversion rate by device</h3>
            <RankedBars
              data={s.devices.map((d) => ({
                key: d.key,
                label: d.label,
                value: d.cvr,
                detail: `${formatPercent(d.share, 0)} of sessions · AOV ${formatCurrency(d.aov, s.currency)}`,
              }))}
              format="percent"
              currency={s.currency}
              measure="Conversion rate"
            />
            <p className="mt-3 text-sm text-muted-foreground">{s.insights.devices}</p>
          </div>
          <div className={PANEL}>
            <h3 className="mb-3 text-sm font-semibold">Revenue · daily</h3>
            <TrendChart
              data={s.series}
              metric="revenue"
              format="currency"
              currency={s.currency}
              label="Revenue"
              showCompare
              height={180}
            />
            <p className="mt-3 text-sm text-muted-foreground">{s.insights.revenue}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
