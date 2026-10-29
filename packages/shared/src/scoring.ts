import { CHECK_CATEGORIES, type CheckCategory, type FindingStatus } from './constants.js';
import type { CategoryScore, CategoryScores } from './schemas/audit.js';

/**
 * Category weights for the overall score (PRD §4). Must sum to 100.
 * Product Page carries the highest weight per PRD §5.
 */
export const CATEGORY_WEIGHTS: Record<CheckCategory, number> = {
  product_page: 25,
  speed: 15,
  trust: 15,
  cart_checkout: 15,
  aov_levers: 10,
  navigation_discovery: 10,
  mobile_ux: 10,
};

/** Effort at or below this is a "quick win" (PRD §4). */
export const QUICK_WIN_MAX_EFFORT = 2;

/** `warning` counts as half a pass when computing category pass rates. */
export const WARNING_PASS_CREDIT = 0.5;

/** Score bands used for labels and colors in the UI. */
export const SCORE_BANDS = [
  { min: 85, label: 'Excellent', tone: 'good' },
  { min: 70, label: 'Good', tone: 'good' },
  { min: 50, label: 'Needs work', tone: 'warn' },
  { min: 0, label: 'Poor', tone: 'bad' },
] as const;
export type ScoreTone = (typeof SCORE_BANDS)[number]['tone'];

export interface ScorableFinding {
  category: CheckCategory;
  status: FindingStatus;
  /** Weight within the category; we use impact (1–5). */
  impact: number;
}

export interface PrioritizableFinding extends ScorableFinding {
  effort: number;
  confidence: number;
  priorityScore: number;
  isAov: boolean;
}

/** `priorityScore = (impact × confidence) / effort` (PRD §4), rounded to 3 decimals. */
export function computePriorityScore(impact: number, effort: number, confidence: number): number {
  if (effort <= 0) throw new RangeError('effort must be > 0');
  return round((impact * confidence) / effort, 3);
}

/**
 * Weighted pass rate per category. `not_detectable` findings are excluded from the
 * denominator; a category with nothing detectable gets `score: null`.
 */
export function computeCategoryScores(findings: readonly ScorableFinding[]): CategoryScores {
  const result = {} as Record<CheckCategory, CategoryScore>;
  for (const category of CHECK_CATEGORIES) {
    let earned = 0;
    let possible = 0;
    const counts = { passed: 0, failed: 0, warning: 0, notDetectable: 0, total: 0 };
    for (const f of findings) {
      if (f.category !== category) continue;
      counts.total += 1;
      switch (f.status) {
        case 'pass':
          counts.passed += 1;
          earned += f.impact;
          possible += f.impact;
          break;
        case 'warning':
          counts.warning += 1;
          earned += f.impact * WARNING_PASS_CREDIT;
          possible += f.impact;
          break;
        case 'fail':
          counts.failed += 1;
          possible += f.impact;
          break;
        case 'not_detectable':
          counts.notDetectable += 1;
          break;
      }
    }
    result[category] = {
      score: possible > 0 ? round((earned / possible) * 100, 0) : null,
      ...counts,
    };
  }
  return result;
}

/**
 * Weighted average of category scores. Categories with `score: null` are excluded and the
 * remaining weights are renormalized. Returns null when no category is scorable.
 */
export function computeOverallScore(
  categoryScores: CategoryScores,
  weights: Record<CheckCategory, number> = CATEGORY_WEIGHTS,
): number | null {
  let weighted = 0;
  let weightSum = 0;
  for (const category of CHECK_CATEGORIES) {
    const entry = categoryScores[category];
    if (entry.score === null) continue;
    const w = weights[category];
    weighted += entry.score * w;
    weightSum += w;
  }
  return weightSum > 0 ? round(weighted / weightSum, 0) : null;
}

/** Sort key: highest priority first, then higher impact, then lower effort. */
export function comparePriority(a: PrioritizableFinding, b: PrioritizableFinding): number {
  return b.priorityScore - a.priorityScore || b.impact - a.impact || a.effort - b.effort;
}

function isActionable(f: PrioritizableFinding): boolean {
  return f.status === 'fail' || f.status === 'warning';
}

/** "Top N quick wins": actionable findings with effort ≤ 2, by priority. */
export function selectQuickWins<T extends PrioritizableFinding>(
  findings: readonly T[],
  n = 5,
): T[] {
  return findings
    .filter((f) => isActionable(f) && f.effort <= QUICK_WIN_MAX_EFFORT)
    .sort(comparePriority)
    .slice(0, n);
}

/** "Biggest AOV opportunities": actionable AOV-tagged findings, by priority. */
export function selectAovOpportunities<T extends PrioritizableFinding>(
  findings: readonly T[],
  n = 5,
): T[] {
  return findings
    .filter((f) => isActionable(f) && f.isAov)
    .sort(comparePriority)
    .slice(0, n);
}

export function scoreBand(score: number): (typeof SCORE_BANDS)[number] {
  const clamped = Math.max(0, Math.min(100, score));
  // SCORE_BANDS is ordered by descending `min` and the last band has min 0, so a match
  // always exists; the explicit fallback keeps the return type non-optional.
  return SCORE_BANDS.find((b) => clamped >= b.min) ?? SCORE_BANDS[3];
}

/** Severity tone for an actionable finding card (UI). */
export function findingTone(status: FindingStatus, impact: number): ScoreTone | 'neutral' {
  if (status === 'pass') return 'good';
  if (status === 'not_detectable') return 'neutral';
  if (status === 'warning') return 'warn';
  return impact >= 4 ? 'bad' : 'warn';
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
