/**
 * Revenue impact estimator (Phase 2, B1 — docs/plans/phase-2.md).
 *
 * Every number here is derived from (a) merchant- or Shopify-provided store metrics and (b) a
 * sourced uplift range declared on the check. Nothing is estimated without both; callers must
 * render the inputs, the range and the source next to the result (PRD §0 "no fake data").
 */
import { currencyFormatOptions, formatMoney, toUsd, type UsdRates } from './money';
import type {
  ExperimentScenario,
  RevenueEstimate,
  StoreMetrics,
  UpliftRange,
} from './schemas/index';

export interface FindingRevenueInput {
  /** Store metrics (source is carried into the estimate). */
  metrics: Pick<StoreMetrics, 'monthlySessions' | 'conversionRate' | 'aov' | 'currency' | 'source'>;
  /** Sourced uplift range (admin override already applied by the caller). */
  uplift: UpliftRange;
  /** `metrics` were converted to US dollars from this currency and AOV (see `metricsInUsd`). */
  convertedFrom?: { currency: string; aov: number } | null;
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
export function estimateFindingRevenue({
  metrics,
  uplift,
  convertedFrom,
}: FindingRevenueInput): RevenueEstimate {
  const baseline = monthlyRevenue(metrics);
  const metricLabel = uplift.metric === 'aov' ? 'average order value' : 'conversion rate';
  const aov = `${formatMoney(metrics.aov, metrics.currency)} AOV${
    convertedFrom
      ? ` (≈ converted from ${formatMoney(convertedFrom.aov, convertedFrom.currency)})`
      : ''
  }`;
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
      `Baseline: ${metrics.monthlySessions.toLocaleString('en-US')} sessions/month × ${formatPercent(metrics.conversionRate)} conversion × ${aov}.`,
      `Applies a ${formatPercent(uplift.low)}–${formatPercent(uplift.high)} relative lift in ${metricLabel}, the range reported by the cited source; your store may differ.`,
      'Estimates are not forecasts: fixes interact, seasonality and traffic mix change, and the only proof is a measured before/after or a split test.',
    ],
  };
}

export interface ExperimentEstimate {
  /** Orders a month at the baseline rate. */
  baselineOrders: number;
  /** Orders a month at the target rate, minus the baseline; negative when the target is lower. */
  orderChange: number;
  /** The change in first-order revenue a month, in the scenario's currency. */
  revenueChange: number;
  /** The target relative to the baseline: 0.1 = 10% higher. */
  relativeChange: number;
}

/**
 * What one experiment would be worth a month if the merchant's own target came true. Counts the
 * first order only: later subscription renewals are never included. Kept apart from
 * `estimateFindingRevenue`, whose range comes from a cited study.
 */
export function estimateExperiment(s: ExperimentScenario): ExperimentEstimate {
  const at = (conversionRate: number) =>
    monthlyRevenue({ monthlySessions: s.eligibleSessions, conversionRate, aov: s.aov });
  const baselineOrders = s.eligibleSessions * s.baselineRate;
  return {
    baselineOrders: round2(baselineOrders),
    orderChange: round2(s.eligibleSessions * s.targetRate - baselineOrders),
    revenueChange: round2(at(s.targetRate) - at(s.baselineRate)),
    relativeChange: s.targetRate / s.baselineRate - 1,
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

/** Compact money formatting for ranges, e.g. "$1.2K–$4.8K" (ISO code when not in US dollars). */
export function formatMoneyRange(low: number, high: number, currency: string): string {
  const fmt = new Intl.NumberFormat('en-US', {
    ...currencyFormatOptions(currency),
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  return `${fmt.format(low)}–${fmt.format(high)}`;
}

/**
 * Store metrics with the AOV in US dollars, for estimates shown in dollars (ADR-017). Unchanged,
 * with `convertedFrom: null`, when they already are or there is no rate for their currency (the
 * estimate then shows the ISO code). The merchant's own inputs are never overwritten: callers
 * keep the original metrics for the form.
 */
export function metricsInUsd<M extends Pick<StoreMetrics, 'aov' | 'currency'>>(
  metrics: M,
  rates: UsdRates | null | undefined,
): { metrics: M; convertedFrom: { currency: string; aov: number } | null } {
  const currency = metrics.currency.toUpperCase();
  if (currency === 'USD') return { metrics, convertedFrom: null };
  const aov = toUsd(metrics.aov, currency, rates);
  if (aov === null) return { metrics, convertedFrom: null };
  return {
    metrics: { ...metrics, aov: round2(aov), currency: 'USD' },
    convertedFrom: { currency, aov: metrics.aov },
  };
}
