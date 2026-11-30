import type { AnalyticsInsightKey, AnalyticsSnapshot, BreakdownRow, SeriesPoint } from './types';
import { describeRelative, formatCurrency, formatDay, formatPercent } from './format';
import { isCatchAll } from './metrics';

/**
 * Rule-based, plain-English takeaways — one per chart/table. Deterministic (no LLM): every
 * sentence is traceable to numbers on the same screen. Each rule degrades to a neutral
 * sentence when the data is too thin to say anything (never invents a trend).
 */

type SnapshotBase = Omit<AnalyticsSnapshot, 'insights'>;

/** Rows below this share of sessions are too small to single out. */
const MIN_SHARE = 0.05;
/** And below this many sessions a CVR difference is mostly noise. */
const MIN_SESSIONS = 100;
/** Relative differences smaller than this are reported as "in line". */
const NOTABLE = 0.1;

function pctChange(delta: number): string {
  const pct = Math.abs(delta * 100).toFixed(0);
  return delta >= 0 ? `up ${pct}%` : `down ${pct}%`;
}

function compareClause(delta: number | null): string {
  if (delta == null) return '';
  if (Math.abs(delta) < 0.01) return ', flat vs the previous period';
  return `, ${pctChange(delta)} vs the previous period`;
}

function peakDay(series: readonly SeriesPoint[], key: 'sessions' | 'revenue'): SeriesPoint | null {
  let best: SeriesPoint | null = null;
  for (const p of series) if (!best || p[key] > best[key]) best = p;
  return best && best[key] > 0 ? best : null;
}

function sessionsInsight(s: SnapshotBase): string {
  if (s.totals.sessions === 0) return 'No sessions were recorded in this period.';
  const delta = s.kpis.find((k) => k.key === 'sessions')?.delta ?? null;
  const peak = peakDay(s.series, 'sessions');
  const peakText = peak ? ` Busiest day: ${formatDay(peak.date)}.` : '';
  return `${s.totals.sessions.toLocaleString('en-US')} sessions${compareClause(delta)}.${peakText}`;
}

/**
 * Revenue = sessions × CVR × AOV, so the log of the revenue ratio splits exactly into the three
 * drivers' log ratios. The driver with the largest absolute contribution explains the change.
 */
function revenueInsight(s: SnapshotBase): string {
  const cur = s.totals;
  const prev = s.previousTotals;
  const total = formatCurrency(cur.revenue, s.currency);
  if (cur.revenue === 0) return 'No revenue was recorded in this period.';
  if (!prev || prev.revenue === 0 || prev.sessions === 0 || prev.orders === 0 || cur.orders === 0)
    return `${total} revenue from ${cur.orders.toLocaleString('en-US')} orders.`;

  const drivers = [
    { name: 'traffic', log: Math.log(cur.sessions / prev.sessions) },
    { name: 'conversion rate', log: Math.log(cur.conversionRate / prev.conversionRate) },
    { name: 'order value', log: Math.log(cur.aov / prev.aov) },
  ].sort((a, b) => Math.abs(b.log) - Math.abs(a.log));
  const delta = cur.revenue / prev.revenue - 1;
  const top = drivers[0];
  if (!top || Math.abs(delta) < 0.01) return `${total} revenue, flat vs the previous period.`;
  const driverDelta = Math.exp(top.log) - 1;
  return `${total} revenue, ${pctChange(delta)} — mostly driven by ${top.name} (${pctChange(driverDelta)}).`;
}

function cvrInsight(s: SnapshotBase): string {
  const days = s.series.filter((p) => p.sessions > 0);
  if (days.length < 4) return `Conversion rate: ${formatPercent(s.totals.conversionRate)}.`;
  // Compare the first and second half of the period, session-weighted, to describe the trend.
  const half = Math.floor(days.length / 2);
  const weighted = (pts: SeriesPoint[]) => {
    const sessions = pts.reduce((a, p) => a + p.sessions, 0);
    const orders = pts.reduce((a, p) => a + p.conversionRate * p.sessions, 0);
    return sessions > 0 ? orders / sessions : 0;
  };
  const first = weighted(days.slice(0, half));
  const second = weighted(days.slice(half));
  const base = `Conversion rate averaged ${formatPercent(s.totals.conversionRate)}`;
  if (first === 0) return `${base}.`;
  const rel = second / first - 1;
  if (Math.abs(rel) < 0.05) return `${base} and held steady through the period.`;
  return `${base}; it ${rel > 0 ? 'improved' : 'slipped'} from ${formatPercent(first)} in the first half to ${formatPercent(second)} in the second.`;
}

const FUNNEL_ADVICE: Record<string, string> = {
  productViews:
    'Most visitors never open a product: make homepage and collection cards clearer and link bestsellers above the fold.',
  addToCarts:
    'Shoppers view products but do not add them: strengthen the product page (reviews near the title, clear price, shipping info and trust near the button).',
  checkouts:
    'Carts are abandoned before checkout: show the full cost early, add express pay in the cart and remove surprise fees.',
  orders:
    'Checkouts do not complete: offer guest checkout, more payment methods and fewer form fields.',
};

function funnelInsight(s: SnapshotBase): string {
  const steps = s.funnel.slice(1);
  if (s.totals.sessions === 0 || steps.length === 0) return 'No funnel data in this period.';
  const worst = steps.reduce((a, b) => (b.dropOff > a.dropOff ? b : a));
  const idx = s.funnel.findIndex((f) => f.key === worst.key);
  const from = s.funnel[idx - 1]?.label ?? 'Previous step';
  return `Biggest leak: ${from} → ${worst.label}, where ${formatPercent(worst.dropOff, 0)} drop off. ${FUNNEL_ADVICE[worst.key] ?? ''}`.trim();
}

function significant(rows: readonly BreakdownRow[]): BreakdownRow[] {
  return rows.filter(
    (r) => !isCatchAll(r.key) && r.share >= MIN_SHARE && r.sessions >= MIN_SESSIONS,
  );
}

function landingInsight(s: SnapshotBase): string {
  const rows = significant(s.landingPages);
  const site = s.totals.conversionRate;
  if (rows.length === 0 || site === 0) return 'Not enough landing-page traffic to compare pages.';
  const worst = rows.reduce((a, b) => (b.cvr < a.cvr ? b : a));
  const rel = worst.cvr / site - 1;
  if (rel > -NOTABLE) return 'All major landing pages convert in line with the site average.';
  return `${worst.label} brings ${formatPercent(worst.share, 0)} of sessions but converts ${describeRelative(rel)} the site average (${formatPercent(worst.cvr)} vs ${formatPercent(site)}) — the first page to improve.`;
}

function productsInsight(s: SnapshotBase): string {
  const byViews = [...s.products].sort((a, b) => b.views - a.views).slice(0, 10);
  const viewed = byViews.filter((p) => p.views >= MIN_SESSIONS);
  if (viewed.length < 2) return 'Not enough product views to compare products.';
  const totalViews = viewed.reduce((a, p) => a + p.views, 0);
  const avg = totalViews > 0 ? viewed.reduce((a, p) => a + p.purchases, 0) / totalViews : 0;
  const worst = viewed.reduce((a, b) => (b.cvr < a.cvr ? b : a));
  const top = s.products[0];
  const topText = top ? `${top.name} leads revenue. ` : '';
  const rel = avg > 0 ? worst.cvr / avg - 1 : 0;
  if (rel > -NOTABLE) return `${topText}Top products convert at similar rates.`;
  return `${topText}${worst.name} is among the most viewed but converts ${describeRelative(rel)} the other top products — check its price, photos and reviews.`;
}

function channelsInsight(s: SnapshotBase): string {
  const rows = significant(s.channels);
  const biggest = rows[0];
  if (rows.length < 2 || !biggest) return 'Not enough channel data to compare sources.';
  const best = rows.reduce((a, b) => (b.cvr > a.cvr ? b : a));
  if (best.key === biggest.key)
    return `${best.label} is both your largest and best-converting channel (${formatPercent(best.cvr)}).`;
  return `${best.label} converts best (${formatPercent(best.cvr)}) on ${formatPercent(best.share, 0)} of sessions, while ${biggest.label} drives the most traffic at ${formatPercent(biggest.cvr)} — grow ${best.label} or fix the ${biggest.label} landing experience.`;
}

function devicesInsight(s: SnapshotBase): string {
  const mobile = s.devices.find((d) => d.key === 'mobile');
  const desktop = s.devices.find((d) => d.key === 'desktop');
  if (!mobile || !desktop || desktop.cvr === 0 || mobile.sessions < MIN_SESSIONS)
    return 'Not enough device data to compare mobile and desktop.';
  const rel = mobile.cvr / desktop.cvr - 1;
  if (Math.abs(rel) < NOTABLE)
    return `Mobile (${formatPercent(mobile.share, 0)} of sessions) converts in line with desktop.`;
  return `Mobile brings ${formatPercent(mobile.share, 0)} of sessions and converts ${describeRelative(rel)} desktop (${formatPercent(mobile.cvr)} vs ${formatPercent(desktop.cvr)})${rel < 0 ? ' — mobile product page and checkout fixes have the most upside.' : '.'}`;
}

export function analyticsInsights(s: SnapshotBase): Record<AnalyticsInsightKey, string> {
  return {
    sessions: sessionsInsight(s),
    revenue: revenueInsight(s),
    conversionRate: cvrInsight(s),
    funnel: funnelInsight(s),
    landingPages: landingInsight(s),
    products: productsInsight(s),
    channels: channelsInsight(s),
    devices: devicesInsight(s),
  };
}
