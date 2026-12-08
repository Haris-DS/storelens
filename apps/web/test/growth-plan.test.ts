import { describe, expect, it } from 'vitest';
import type { FindingView } from '@storelens/shared';
import { buildGrowthPlan, hoursLabel } from '@/lib/growth-plan';

function f(i: number, o: Partial<FindingView> = {}): FindingView {
  return {
    id: `f${i}`,
    checkId: `pdp.check_${i}`,
    category: 'product_page',
    pageType: 'product',
    device: 'mobile',
    status: 'fail',
    impact: 4,
    effort: 2,
    confidence: 1,
    priorityScore: 10 - i,
    title: `Check ${i}`,
    summary: null,
    whyItMatters: 'why',
    personalizedTitle: null,
    personalizedWhy: null,
    evidence: [],
    fixGuide: { what: 'w', why: 'y', steps: [], freeOption: '', appOption: '', measure: 'm' },
    isAov: false,
    progress: null,
    ...o,
  } as FindingView;
}

describe('buildGrowthPlan', () => {
  const findings = [
    f(1, { effort: 1 }),
    f(2, { effort: 2 }),
    f(3, { effort: 4, impact: 5 }),
    f(4, { effort: 3, impact: 4, isAov: true }),
    f(5, { effort: 3, impact: 2 }),
    f(6, { status: 'pass' }),
    f(7, { status: 'not_detectable' }),
  ];
  const plan = buildGrowthPlan({
    findings,
    marketFocus: [
      {
        title: 'Offer Klarna',
        detail: 'd',
        reach: 20,
        priority: 'high',
        markets: [{ code: 'GB', name: 'United Kingdom', share: 20 }],
      },
    ],
  });

  it('puts low-effort fixes first, then high-impact work, then growth', () => {
    expect(plan.phases.map((p) => p.key)).toEqual(['quick-wins', 'conversion', 'growth']);
    expect(plan.phases[0]?.items.map((i) => i.checkId)).toEqual(['pdp.check_1', 'pdp.check_2']);
    expect(plan.phases[1]?.items.map((i) => i.checkId)).toEqual(['pdp.check_3', 'pdp.check_4']);
    expect(plan.phases[2]?.items[0]?.title).toBe('Offer Klarna');
    expect(plan.phases[2]?.items.some((i) => i.checkId === 'pdp.check_5')).toBe(true);
  });
  it('never includes passed or unverifiable checks, and each fix only once', () => {
    const ids = plan.phases.flatMap((p) => p.items.map((i) => i.checkId)).filter(Boolean);
    expect(ids).not.toContain('pdp.check_6');
    expect(ids).not.toContain('pdp.check_7');
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('adds up hours per phase and in total', () => {
    const total = plan.phases.reduce((n, p) => n + p.hours[1], 0);
    expect(plan.hours[1]).toBe(total);
    expect(hoursLabel([1.5, 4])).toBe('1.5–4 h');
    expect(hoursLabel([16, 40])).toBe('2–5 days');
  });
  it('returns no phases when nothing needs fixing', () => {
    expect(buildGrowthPlan({ findings: [f(1, { status: 'pass' })] }).phases).toEqual([]);
  });
});
