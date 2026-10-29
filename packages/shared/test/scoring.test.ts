import { describe, expect, it } from 'vitest';
import {
  CATEGORY_WEIGHTS,
  CHECK_CATEGORIES,
  computeCategoryScores,
  computeOverallScore,
  computePriorityScore,
  findingTone,
  scoreBand,
  selectAovOpportunities,
  selectQuickWins,
  type PrioritizableFinding,
} from '../src/index.js';

function f(partial: Partial<PrioritizableFinding> & Pick<PrioritizableFinding, 'status'>) {
  const impact = partial.impact ?? 3;
  const effort = partial.effort ?? 3;
  const confidence = partial.confidence ?? 1;
  return {
    category: 'product_page',
    impact,
    effort,
    confidence,
    isAov: false,
    priorityScore: computePriorityScore(impact, effort, confidence),
    ...partial,
  } satisfies PrioritizableFinding;
}

describe('CATEGORY_WEIGHTS', () => {
  it('covers every category and sums to 100', () => {
    expect(Object.keys(CATEGORY_WEIGHTS).sort()).toEqual([...CHECK_CATEGORIES].sort());
    expect(Object.values(CATEGORY_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('computePriorityScore', () => {
  it('is (impact × confidence) / effort', () => {
    expect(computePriorityScore(5, 1, 1)).toBe(5);
    expect(computePriorityScore(4, 2, 0.5)).toBe(1);
    expect(computePriorityScore(3, 4, 0.9)).toBe(0.675);
  });
  it('rejects zero effort', () => {
    expect(() => computePriorityScore(3, 0, 1)).toThrow(RangeError);
  });
});

describe('computeCategoryScores', () => {
  it('computes an impact-weighted pass rate and excludes not_detectable', () => {
    const scores = computeCategoryScores([
      f({ status: 'pass', impact: 5 }),
      f({ status: 'fail', impact: 5 }),
      f({ status: 'not_detectable', impact: 5 }),
    ]);
    expect(scores.product_page).toEqual({
      score: 50,
      passed: 1,
      failed: 1,
      warning: 0,
      notDetectable: 1,
      total: 3,
    });
  });

  it('gives warnings half credit', () => {
    const scores = computeCategoryScores([f({ status: 'warning', impact: 4 })]);
    expect(scores.product_page.score).toBe(50);
  });

  it('returns null for categories with nothing detectable', () => {
    const scores = computeCategoryScores([f({ status: 'not_detectable' })]);
    expect(scores.product_page.score).toBeNull();
    expect(scores.speed.score).toBeNull();
    expect(scores.speed.total).toBe(0);
  });
});

describe('computeOverallScore', () => {
  it('renormalizes weights over scorable categories', () => {
    const scores = computeCategoryScores([
      f({ status: 'pass', category: 'product_page' }), // 100, weight 25
      f({ status: 'fail', category: 'speed' }), // 0, weight 15
    ]);
    // (100*25 + 0*15) / 40 = 62.5 → 63
    expect(computeOverallScore(scores)).toBe(63);
  });
  it('returns null when nothing is scorable', () => {
    expect(computeOverallScore(computeCategoryScores([]))).toBeNull();
  });
});

describe('selectQuickWins / selectAovOpportunities', () => {
  const findings = [
    f({ status: 'fail', impact: 5, effort: 1 }), // priority 5
    f({ status: 'fail', impact: 5, effort: 3 }), // effort too high for quick win
    f({ status: 'warning', impact: 3, effort: 2, isAov: true }), // 1.5
    f({ status: 'pass', impact: 5, effort: 1 }), // passes are never opportunities
    f({ status: 'fail', impact: 4, effort: 2, isAov: true, category: 'aov_levers' }), // 2
    f({ status: 'not_detectable', impact: 5, effort: 1, isAov: true }),
  ];

  it('picks actionable findings with effort ≤ 2 by priority', () => {
    const wins = selectQuickWins(findings, 5);
    expect(wins.map((w) => w.priorityScore)).toEqual([5, 2, 1.5]);
  });

  it('limits quick wins to n', () => {
    expect(selectQuickWins(findings, 1)).toHaveLength(1);
  });

  it('picks actionable AOV findings only', () => {
    const aov = selectAovOpportunities(findings);
    expect(aov).toHaveLength(2);
    expect(aov.every((x) => x.isAov && x.status !== 'pass')).toBe(true);
    expect(aov[0]!.priorityScore).toBe(2);
  });
});

describe('scoreBand / findingTone', () => {
  it('maps scores to bands', () => {
    expect(scoreBand(100).label).toBe('Excellent');
    expect(scoreBand(85).label).toBe('Excellent');
    expect(scoreBand(84).label).toBe('Good');
    expect(scoreBand(69).label).toBe('Needs work');
    expect(scoreBand(0).label).toBe('Poor');
    expect(scoreBand(-5).label).toBe('Poor');
  });
  it('maps finding status/impact to a tone', () => {
    expect(findingTone('pass', 5)).toBe('good');
    expect(findingTone('not_detectable', 5)).toBe('neutral');
    expect(findingTone('warning', 5)).toBe('warn');
    expect(findingTone('fail', 4)).toBe('bad');
    expect(findingTone('fail', 2)).toBe('warn');
  });
});
