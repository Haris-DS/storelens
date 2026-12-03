import { CHECK_CATEGORIES, type CheckCategory, type FindingStatus } from './constants';
import type { CategoryScore, CategoryScores } from './schemas/audit';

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
  /** Readiness to measure and test; reported, never part of the overall score. */
  measurement: 0,
};

/** Effort at or below this is a "quick win" (PRD §4). */
export const QUICK_WIN_MAX_EFFORT = 2;

/** `warning` counts as half a pass when computing category pass rates. */
export const WARNING_PASS_CREDIT = 0.5;

/**
 * Findings at or above this confidence were directly observed on the page; below it they are
 * inferences (e.g. "no app script detected") that the merchant should verify.
 */
export const OBSERVED_CONFIDENCE = 0.7;

/** Low-confidence (inferred) findings count at this fraction of their weight in scores. */
export const INFERRED_WEIGHT = 0.5;

/**
 * A category is only scored when at least this share of its checks (and at least two, or all
 * of them if fewer) could be evaluated. A score built from one check out of eight is noise.
 */
export const MIN_CATEGORY_COVERAGE = 0.4;

/** The overall score needs scorable categories carrying at least this much of the total weight. */
export const MIN_OVERALL_WEIGHT_COVERAGE = 0.5;

export type FindingBasis = 'observed' | 'inferred';

export function findingBasis(confidence: number): FindingBasis {
  return confidence >= OBSERVED_CONFIDENCE ? 'observed' : 'inferred';
}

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
  /** 0–1; inferred findings (below OBSERVED_CONFIDENCE) carry less weight. Defaults to 1. */
  confidence?: number;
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
 * denominator; a category without enough detectable checks (MIN_CATEGORY_COVERAGE) gets
 * `score: null` rather than a misleading number. Inferred findings count at INFERRED_WEIGHT.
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
      const weight =
        f.impact * (findingBasis(f.confidence ?? 1) === 'observed' ? 1 : INFERRED_WEIGHT);
      switch (f.status) {
        case 'pass':
          counts.passed += 1;
          earned += weight;
          possible += weight;
          break;
        case 'warning':
          counts.warning += 1;
          earned += weight * WARNING_PASS_CREDIT;
          possible += weight;
          break;
        case 'fail':
          counts.failed += 1;
          possible += weight;
          break;
        case 'not_detectable':
          counts.notDetectable += 1;
          break;
      }
    }
    const detectable = counts.total - counts.notDetectable;
    const covered =
      detectable >= Math.min(2, counts.total) &&
      detectable / Math.max(counts.total, 1) >= MIN_CATEGORY_COVERAGE;
    result[category] = {
      score: possible > 0 && covered ? round((earned / possible) * 100, 0) : null,
      ...counts,
    };
  }
  return result;
}

/**
 * One score for a single page (the page the merchant pasted): the same weighting as category
 * scores (impact, inferred findings at half weight, warnings at half credit) and the same
 * coverage rule, across all of the page's findings. Null when too little could be verified.
 */
export function computePageScore(findings: readonly ScorableFinding[]): number | null {
  let earned = 0;
  let possible = 0;
  let detectable = 0;
  for (const f of findings) {
    if (f.status === 'not_detectable') continue;
    detectable += 1;
    const weight =
      f.impact * (findingBasis(f.confidence ?? 1) === 'observed' ? 1 : INFERRED_WEIGHT);
    possible += weight;
    if (f.status === 'pass') earned += weight;
    else if (f.status === 'warning') earned += weight * WARNING_PASS_CREDIT;
  }
  const covered =
    detectable >= Math.min(2, findings.length) &&
    detectable / Math.max(findings.length, 1) >= MIN_CATEGORY_COVERAGE;
  return possible > 0 && covered ? round((earned / possible) * 100, 0) : null;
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
  const totalWeight = CHECK_CATEGORIES.reduce((sum, c) => sum + weights[c], 0);
  if (weightSum === 0 || weightSum / totalWeight < MIN_OVERALL_WEIGHT_COVERAGE) return null;
  return round(weighted / weightSum, 0);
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
