/**
 * Revenue impact estimator (Phase 2, B1 — docs/plans/phase-2.md).
 *
 * Every number here is derived from (a) merchant- or Shopify-provided store metrics and (b) a
 * sourced uplift range declared on the check. Nothing is estimated without both; callers must
 * render the inputs, the range and the source next to the result (PRD §0 "no fake data").
 */
import type { RevenueEstimate, StoreMetrics, UpliftRange } from './schemas/index';

export interface FindingRevenueInput {
  /** Store metrics (source is carried into the estimate). */
  metrics: Pick<StoreMetrics, 'monthlySessions' | 'conversionRate' | 'aov' | 'currency' | 'source'>;
  /** Sourced uplift range (admin override already applied by the caller). */
  uplift: UpliftRange;
}

/** Monthly revenue baseline = sessions × conversion rate × AOV. */
export function monthlyRevenue(
  m: Pick<StoreMetrics, 'monthlySessions' | 'conversionRate' | 'aov'>,
): number {
  return m.monthlySessions * m.conversionRate * m.aov;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Estimate the monthly revenue range a fix could add. A relative uplift on either conversion
 * rate or AOV scales monthly revenue by the same factor, so both metrics use
 * `baseline × uplift`; the metric only changes the wording of the assumptions.
 */
export function estimateFindingRevenue({ metrics, uplift }: FindingRevenueInput): RevenueEstimate {
  const baseline = monthlyRevenue(metrics);
  const metricLabel = uplift.metric === 'aov' ? 'average order value' : 'conversion rate';
  return {
    currency: metrics.currency,
    lowMonthly: round2(baseline * uplift.low),
    highMonthly: round2(baseline * uplift.high),
    metric: uplift.metric,
    inputs: {
      monthlySessions: metrics.monthlySessions,
      conversionRate: metrics.conversionRate,
      aov: metrics.aov,
      source: metrics.source,
    },
    uplift: { low: uplift.low, high: uplift.high },
    source: uplift.source,
    assumptions: [
      `Baseline: ${metrics.monthlySessions.toLocaleString('en-US')} sessions/month × ${formatPercent(metrics.conversionRate)} conversion × ${metrics.currency} ${metrics.aov} AOV.`,
      `Applies a ${formatPercent(uplift.low)}–${formatPercent(uplift.high)} relative lift in ${metricLabel}, the range reported by the cited source; your store may differ.`,
      'Estimates are not forecasts: fixes interact, seasonality and traffic mix change, and the only proof is a measured before/after or a split test.',
    ],
  };
}

/** Sum of per-finding ranges. Fixes overlap, so the total is a ceiling, not an expectation. */
export function totalRevenueRange(
  estimates: ReadonlyArray<Pick<RevenueEstimate, 'lowMonthly' | 'highMonthly'>>,
): { lowMonthly: number; highMonthly: number } {
  return estimates.reduce(
    (acc, e) => ({
      lowMonthly: round2(acc.lowMonthly + e.lowMonthly),
      highMonthly: round2(acc.highMonthly + e.highMonthly),
    }),
    { lowMonthly: 0, highMonthly: 0 },
  );
}

export function formatPercent(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits).replace(/\.0$/, '')}%`;
}

/** Compact money formatting for ranges, e.g. "$1.2k–$4.8k / month". */
export function formatMoneyRange(low: number, high: number, currency: string): string {
  const fmt = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  return `${fmt.format(low)}–${fmt.format(high)}`;
}
