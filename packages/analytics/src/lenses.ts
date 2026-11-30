import { signalScore, type SiteSignals } from './site-signals';

/**
 * The five audit lenses shown on the dashboard. CRO, UX and Performance are views over the
 * existing 41 checks (their category scores, weighted as in the overall score); SEO and
 * Analytics come from the captured-page signals. Each lens says what it is based on.
 */

export type LensKey = 'cro' | 'ux' | 'analytics' | 'performance' | 'seo';

export interface Lens {
  key: LensKey;
  /** Hidden on free-tier reports (shown as an upgrade prompt instead of a score). */
  locked?: boolean;
  label: string;
  short: string;
  score: number | null;
  /** What the score is computed from — shown under the number. */
  basis: string;
}

/** Category scores as produced by @storelens/shared computeCategoryScores (score 0–100 | null). */
export type CategoryScoreMap = Record<
  string,
  | {
      score: number | null;
      passed?: number;
      failed?: number;
      warning?: number;
      notDetectable?: number;
    }
  | undefined
>;

/**
 * A lens is only scored when at least half of its checks could be verified. Otherwise one
 * passing check would show "100 — Strong" for an area we mostly could not see.
 */
export const MIN_LENS_COVERAGE = 0.5;

function coverage(
  scores: CategoryScoreMap | null,
  keys: string[],
): { verified: number; total: number } {
  let verified = 0;
  let total = 0;
  for (const k of keys) {
    const c = scores?.[k];
    if (!c) continue;
    const v = (c.passed ?? 0) + (c.failed ?? 0) + (c.warning ?? 0);
    verified += v;
    total += v + (c.notDetectable ?? 0);
  }
  return { verified, total };
}

/** Score + basis for a check-based lens, withholding the score on thin evidence. */
function checkLens(
  scores: CategoryScoreMap | null,
  parts: Array<[string, number]>,
  basis: string,
): { score: number | null; basis: string } {
  const { verified, total } = coverage(
    scores,
    parts.map(([k]) => k),
  );
  // Older stored scores have no counts: fall back to the score alone.
  if (total > 0 && verified / total < MIN_LENS_COVERAGE)
    return { score: null, basis: `Only ${verified} of ${total} checks could be verified` };
  return { score: weighted(scores, parts), basis };
}

const CRO_PARTS: Array<[string, number]> = [
  ['product_page', 25],
  ['cart_checkout', 15],
  ['trust', 15],
  ['aov_levers', 10],
];
const UX_PARTS: Array<[string, number]> = [
  ['navigation_discovery', 10],
  ['mobile_ux', 10],
];

function weighted(scores: CategoryScoreMap | null, parts: Array<[string, number]>): number | null {
  if (!scores) return null;
  let sum = 0;
  let w = 0;
  for (const [key, weight] of parts) {
    const s = scores[key]?.score;
    if (s == null) continue;
    sum += s * weight;
    w += weight;
  }
  return w > 0 ? Math.round(sum / w) : null;
}

export function buildLenses(scores: CategoryScoreMap | null, signals: SiteSignals | null): Lens[] {
  return [
    {
      key: 'cro',
      label: 'Conversion optimization',
      short: 'CRO',
      ...checkLens(scores, CRO_PARTS, 'Product page, cart & checkout, trust and AOV checks'),
    },
    {
      key: 'ux',
      label: 'User experience',
      short: 'UX',
      ...checkLens(scores, UX_PARTS, 'Navigation, discovery and mobile usability checks'),
    },
    {
      key: 'analytics',
      label: 'Analytics & tracking',
      short: 'Analytics',
      score: signals ? signalScore(signals.analytics.checks) : null,
      basis: 'Tracking tags detected on public pages',
    },
    {
      key: 'performance',
      label: 'Performance',
      short: 'Performance',
      ...checkLens(scores, [['speed', 1]], 'Core Web Vitals and page weight (PageSpeed Insights)'),
    },
    {
      key: 'seo',
      label: 'Search optimization',
      short: 'SEO',
      score: signals ? signalScore(signals.seo) : null,
      basis: 'Titles, meta, headings, structured data, alt text',
    },
  ];
}

/** Interpretation band for any 0–100 score. */
export function scoreVerdict(score: number | null): {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
} {
  if (score == null) return { label: 'Not enough data', tone: 'neutral' };
  if (score >= 80) return { label: 'Strong', tone: 'good' };
  if (score >= 60) return { label: 'Needs work', tone: 'warn' };
  return { label: 'At risk', tone: 'bad' };
}
