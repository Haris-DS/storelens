import type {
  AnalyticsSnapshot,
  BreakdownRow,
  DailyPoint,
  FunnelStep,
  Kpi,
  KpiKey,
  ProductRow,
  RawAnalytics,
  RawBreakdownRow,
  RawProductRow,
  SeriesPoint,
  Totals,
  ValueFormat,
} from './types';
import { analyticsInsights } from './insights';

/** Division that returns 0 instead of NaN/Infinity — empty periods must render as zeros. */
export function ratio(numerator: number, denominator: number): number {
  return denominator > 0 && Number.isFinite(numerator) ? numerator / denominator : 0;
}

/**
 * Relative change from `previous` to `current`. Null when there is no meaningful base
 * (no comparison period, or a zero base where any growth would be "infinite").
 */
export function relativeChange(
  current: number,
  previous: number | null | undefined,
): number | null {
  if (previous == null || previous === 0 || !Number.isFinite(previous)) return null;
  return (current - previous) / previous;
}

/** Sum daily points into period totals and derive every ratio the dashboard shows. */
export function totalsOf(points: readonly DailyPoint[]): Totals {
  const sum = (k: keyof Omit<DailyPoint, 'date'>) => points.reduce((acc, p) => acc + p[k], 0);
  const sessions = sum('sessions');
  const engagedSessions = sum('engagedSessions');
  const addToCarts = sum('addToCarts');
  const orders = sum('orders');
  const revenue = sum('revenue');
  return {
    sessions,
    users: sum('users'),
    engagedSessions,
    productViews: sum('productViews'),
    addToCarts,
    checkouts: sum('checkouts'),
    orders,
    revenue,
    conversionRate: ratio(orders, sessions),
    aov: ratio(revenue, orders),
    // Add-to-cart rate is session-based (share of sessions with an add-to-cart), the
    // definition Shopify and GA4 e-commerce reports use.
    addToCartRate: ratio(addToCarts, sessions),
    // Cart abandonment: carts that never became an order (Baymard definition).
    cartAbandonmentRate: addToCarts > 0 ? Math.max(0, 1 - orders / addToCarts) : 0,
    engagementRate: ratio(engagedSessions, sessions),
    bounceRate: sessions > 0 ? 1 - engagedSessions / sessions : 0,
  };
}

const KPI_META: Record<KpiKey, { label: string; format: ValueFormat; good: 'up' | 'down' }> = {
  sessions: { label: 'Sessions', format: 'number', good: 'up' },
  users: { label: 'Users', format: 'number', good: 'up' },
  conversionRate: { label: 'Conversion rate', format: 'percent', good: 'up' },
  aov: { label: 'Avg. order value', format: 'currency', good: 'up' },
  revenue: { label: 'Revenue', format: 'currency', good: 'up' },
  addToCartRate: { label: 'Add-to-cart rate', format: 'percent', good: 'up' },
  cartAbandonmentRate: { label: 'Cart abandonment', format: 'percent', good: 'down' },
  engagementRate: { label: 'Engagement rate', format: 'percent', good: 'up' },
  bounceRate: { label: 'Bounce rate', format: 'percent', good: 'down' },
};

/** Dashboard KPI order (brief: Sessions, Users, CVR, AOV, Revenue, ATC, abandonment, engagement/bounce). */
export const KPI_ORDER: readonly KpiKey[] = [
  'sessions',
  'users',
  'conversionRate',
  'aov',
  'revenue',
  'addToCartRate',
  'cartAbandonmentRate',
  'engagementRate',
  'bounceRate',
];

export function computeKpis(current: Totals, previous: Totals | null): Kpi[] {
  return KPI_ORDER.map((key) => {
    const meta = KPI_META[key];
    const prev = previous ? previous[key] : null;
    return {
      key,
      label: meta.label,
      value: current[key],
      previous: prev,
      delta: relativeChange(current[key], prev),
      format: meta.format,
      goodDirection: meta.good,
    };
  });
}

/** Whether a KPI moved in its good direction (null when unchanged or unknown). */
export function kpiIsGood(kpi: Pick<Kpi, 'delta' | 'goodDirection'>): boolean | null {
  if (kpi.delta == null || Math.abs(kpi.delta) < 0.0005) return null;
  return kpi.goodDirection === 'up' ? kpi.delta > 0 : kpi.delta < 0;
}

const FUNNEL_LABELS: Array<[FunnelStep['key'], string]> = [
  ['sessions', 'Sessions'],
  ['productViews', 'Product view'],
  ['addToCarts', 'Add to cart'],
  ['checkouts', 'Checkout'],
  ['orders', 'Purchase'],
];

/**
 * Sessions → product view → add to cart → checkout → purchase. Counts are clamped to be
 * non-increasing: sources count events, not unique sessions, and a step larger than its
 * predecessor would render as a negative drop-off.
 */
export function buildFunnel(totals: Totals): FunnelStep[] {
  const steps: FunnelStep[] = [];
  let prev = 0;
  for (const [i, [key, label]] of FUNNEL_LABELS.entries()) {
    const raw = totals[key];
    const count = i === 0 ? raw : Math.min(raw, prev);
    const rateFromPrevious = i === 0 ? 1 : ratio(count, prev);
    steps.push({
      key,
      label,
      count,
      rateFromPrevious,
      dropOff: i === 0 ? 0 : 1 - rateFromPrevious,
      rateFromStart: ratio(count, totals.sessions),
    });
    prev = count;
  }
  return steps;
}

/** Catch-all buckets ("Other", "Unknown", GA4's "(not set)") are never ranked or singled out. */
export function isCatchAll(key: string): boolean {
  return /^(other|unknown|\(not set\)|\(other\))$/i.test(key.trim());
}

/**
 * Breakdown rows with share/CVR/AOV/bounce, sorted by sessions (largest first) with
 * catch-all buckets always last.
 */
export function buildBreakdown(rows: readonly RawBreakdownRow[]): BreakdownRow[] {
  const totalSessions = rows.reduce((a, r) => a + r.sessions, 0);
  return rows
    .map((r) => ({
      key: r.key,
      label: r.label,
      sessions: r.sessions,
      share: ratio(r.sessions, totalSessions),
      orders: r.orders,
      revenue: r.revenue,
      cvr: ratio(r.orders, r.sessions),
      aov: ratio(r.revenue, r.orders),
      bounceRate: r.bouncedSessions == null ? null : ratio(r.bouncedSessions, r.sessions),
    }))
    .sort(
      (a, b) => Number(isCatchAll(a.key)) - Number(isCatchAll(b.key)) || b.sessions - a.sessions,
    );
}

/** Product rows sorted by revenue (largest first). */
export function buildProducts(rows: readonly RawProductRow[]): ProductRow[] {
  return rows
    .map((r) => ({
      ...r,
      addToCartRate: ratio(r.addToCarts, r.views),
      cvr: ratio(r.purchases, r.views),
      aov: ratio(r.revenue, r.purchases),
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

/** Align current and previous days by index (day 1 vs day 1) for overlay charts. */
export function buildSeries(
  current: readonly DailyPoint[],
  previous: readonly DailyPoint[] | null,
): SeriesPoint[] {
  return current.map((p, i) => {
    const q = previous?.[i];
    return {
      date: p.date,
      sessions: p.sessions,
      revenue: p.revenue,
      conversionRate: ratio(p.orders, p.sessions),
      previousDate: q?.date ?? null,
      previousSessions: q ? q.sessions : null,
      previousRevenue: q ? q.revenue : null,
      previousConversionRate: q ? ratio(q.orders, q.sessions) : null,
    };
  });
}

/** Turn any provider's raw data into the snapshot every dashboard renders. */
export function buildAnalyticsSnapshot(raw: RawAnalytics): AnalyticsSnapshot {
  const totals = totalsOf(raw.current);
  const previousTotals = raw.previous && raw.previous.length > 0 ? totalsOf(raw.previous) : null;
  const base = {
    source: raw.source,
    currency: raw.currency,
    range: raw.range,
    compareRange: raw.compareRange,
    totals,
    previousTotals,
    kpis: computeKpis(totals, previousTotals),
    series: buildSeries(raw.current, raw.previous),
    funnel: buildFunnel(totals),
    landingPages: buildBreakdown(raw.landingPages),
    products: buildProducts(raw.products),
    channels: buildBreakdown(raw.channels),
    devices: buildBreakdown(raw.devices),
  };
  return { ...base, insights: analyticsInsights(base) };
}
