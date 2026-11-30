import type {
  BreakdownRow,
  DemographicDimension,
  DemographicsSnapshot,
  RawDemographics,
  SegmentCallout,
  SegmentRow,
} from './types';
import { buildBreakdown, isCatchAll, ratio } from './metrics';
import { describeRelative, formatCurrency, formatPercent } from './format';

/** A segment must hold at least this share of sessions to be called best/weakest. */
export const MIN_SEGMENT_SHARE = 0.02;
/** …and at least this many sessions, so one lucky order cannot crown a segment. */
export const MIN_SEGMENT_SESSIONS = 200;

export const DIMENSION_LABEL: Record<DemographicDimension, string> = {
  age: 'age group',
  gender: 'gender',
  country: 'country',
  region: 'region',
  city: 'city',
  userType: 'visitor type',
  device: 'device',
  browser: 'browser',
  os: 'operating system',
  interest: 'interest',
};

/**
 * Recommendation for the weakest segment: the fixes that address *why* that audience
 * struggles, chosen from the segment's parts (device, age, visitor type, country, browser).
 */
export function weakestRecommendation(row: SegmentRow, siteCvr: number): string {
  const p = row.parts;
  const gap = `${row.label} converts ${describeRelative(row.cvrVsAverage)} the site average (${formatPercent(row.cvr)} vs ${formatPercent(siteCvr)})`;
  const fixes: string[] = [];
  if (p.device === 'mobile')
    fixes.push('add a sticky add-to-cart bar and express pay (Shop Pay / Apple Pay) on mobile');
  if (p.device === 'tablet')
    fixes.push('check the tablet layout for oversized images and a hidden cart button');
  if (p.age === '55-64' || p.age === '65+')
    fixes.push('raise body text to 16px+ and make shipping, returns and a phone number obvious');
  if (p.age === '18-24') fixes.push('test buy-now-pay-later and a first-order discount');
  if (p.userType === 'new')
    fixes.push('surface reviews and trust badges near the button and offer a welcome discount');
  if (p.userType === 'returning')
    fixes.push('send cart-reminder emails and show recently viewed items');
  if (p.country)
    fixes.push(`show prices in local currency and state shipping times to ${p.country}`);
  if (p.browser === 'safari' || p.os === 'ios')
    fixes.push('test checkout on iPhone Safari (input zoom, Apple Pay availability)');
  if (fixes.length === 0)
    fixes.push('review the pages this segment lands on and test a targeted offer');
  return `${gap}: ${fixes.slice(0, 2).join('; ')}.`;
}

/** Recommendation for the best segment: protect and scale what already works. */
export function bestRecommendation(row: SegmentRow, siteCvr: number, currency: string): string {
  return `${row.label} converts ${describeRelative(row.cvrVsAverage)} average (${formatPercent(row.cvr)} vs ${formatPercent(siteCvr)}, AOV ${formatCurrency(row.aov, currency)}): build lookalike ad audiences from these buyers and feature the products they buy on landing pages.`;
}

/**
 * Pick the best and weakest segments among those large enough to be meaningful. Returns null
 * callouts when fewer than two segments qualify (one segment cannot be "best").
 */
export function segmentCallouts(
  segments: readonly SegmentRow[],
  siteCvr: number,
  currency: string,
): { best: SegmentCallout | null; weakest: SegmentCallout | null } {
  const eligible = segments.filter(
    (s) => !isCatchAll(s.key) && s.share >= MIN_SEGMENT_SHARE && s.sessions >= MIN_SEGMENT_SESSIONS,
  );
  if (eligible.length < 2 || siteCvr === 0) return { best: null, weakest: null };
  const best = eligible.reduce((a, b) => (b.cvr > a.cvr ? b : a));
  const weakest = eligible.reduce((a, b) => (b.cvr < a.cvr ? b : a));
  if (best.key === weakest.key) return { best: null, weakest: null };
  return {
    best: {
      segment: best,
      kind: 'best',
      recommendation: bestRecommendation(best, siteCvr, currency),
    },
    weakest: {
      segment: weakest,
      kind: 'weakest',
      recommendation: weakestRecommendation(weakest, siteCvr),
    },
  };
}

function dimensionInsight(
  dim: DemographicDimension,
  rows: BreakdownRow[],
  siteCvr: number,
): string {
  const named = rows.filter((r) => !isCatchAll(r.key));
  const top = named[0];
  if (!top) return `No ${DIMENSION_LABEL[dim]} data in this period.`;
  const big = named.filter((r) => r.share >= 0.05 && r.sessions >= 100);
  const lead = `${top.label} is the largest ${DIMENSION_LABEL[dim]} (${formatPercent(top.share, 0)} of sessions)`;
  if (big.length < 2 || siteCvr === 0) return `${lead}.`;
  const best = big.reduce((a, b) => (b.cvr > a.cvr ? b : a));
  if (best.key === top.key) return `${lead} and also converts best (${formatPercent(best.cvr)}).`;
  return `${lead}; ${best.label} converts best at ${formatPercent(best.cvr)} (${describeRelative(best.cvr / siteCvr - 1)} average).`;
}

export function buildDemographicsSnapshot(raw: RawDemographics): DemographicsSnapshot {
  const dimensions: Partial<Record<DemographicDimension, BreakdownRow[]>> = {};
  for (const [dim, rows] of Object.entries(raw.dimensions) as Array<
    [DemographicDimension, RawDemographics['dimensions'][DemographicDimension]]
  >) {
    if (rows) dimensions[dim] = buildBreakdown(rows);
  }

  // Site CVR from the segment table itself so segment comparisons are internally consistent.
  const totalSessions = raw.segments.reduce((a, s) => a + s.sessions, 0);
  const totalOrders = raw.segments.reduce((a, s) => a + s.orders, 0);
  const siteCvr = ratio(totalOrders, totalSessions);

  const partsByKey = new Map(raw.segments.map((s) => [s.key, s.parts]));
  const segments: SegmentRow[] = buildBreakdown(raw.segments).map((row) => ({
    ...row,
    parts: partsByKey.get(row.key) ?? {},
    cvrVsAverage: siteCvr > 0 ? row.cvr / siteCvr - 1 : 0,
  }));
  const { best, weakest } = segmentCallouts(segments, siteCvr, raw.currency);

  const insights: DemographicsSnapshot['insights'] = {};
  for (const [dim, rows] of Object.entries(dimensions) as Array<
    [DemographicDimension, BreakdownRow[]]
  >)
    insights[dim] = dimensionInsight(dim, rows, siteCvr);
  insights.segments = weakest
    ? weakest.recommendation
    : 'Not enough traffic per segment to single out a best or weakest audience yet.';

  return {
    source: raw.source,
    currency: raw.currency,
    range: raw.range,
    dimensions,
    segments,
    best,
    weakest,
    siteCvr,
    availability: raw.availability,
    insights,
  };
}
