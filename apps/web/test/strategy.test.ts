import { describe, expect, it } from 'vitest';
import type { FindingView } from '@storelens/shared';
import { buildCroStrategy, iceFor, levelFor } from '@/lib/strategy';

function f(id: string, over: Partial<FindingView> = {}): FindingView {
  return {
    id,
    checkId: `pdp.${id}`,
    category: 'product_page',
    pageType: 'product',
    device: 'mobile',
    status: 'fail',
    impact: 4,
    effort: 2,
    confidence: 0.9,
    priorityScore: 1,
    title: `Finding ${id}`,
    summary: null,
    whyItMatters: 'Shoppers need it to decide.',
    personalizedTitle: null,
    personalizedWhy: null,
    evidence: [],
    fixGuide: {
      what: 'Add a sticky add-to-cart bar on mobile. More text.',
      why: '',
      steps: ['s'],
      freeOption: '',
      appOption: '',
      measure: '',
    },
    isAov: false,
    progress: null,
    revenue: null,
    ...over,
  } as FindingView;
}

const counts = (fs: FindingView[]) => ({
  pass: fs.filter((x) => x.status === 'pass').length,
  fail: fs.filter((x) => x.status === 'fail').length,
  warning: fs.filter((x) => x.status === 'warning').length,
  notDetectable: fs.filter((x) => x.status === 'not_detectable').length,
});

describe('levelFor / iceFor', () => {
  it('P0 needs a confirmed, high-impact failure', () => {
    expect(levelFor(f('a'))).toBe('P0');
    expect(levelFor(f('b', { status: 'warning' }))).toBe('P1');
    expect(levelFor(f('c', { confidence: 0.5 }))).toBe('P2'); // validate first
    expect(levelFor(f('d', { impact: 3, effort: 1 }))).toBe('P1');
    expect(levelFor(f('e', { impact: 3, effort: 4 }))).toBe('P2');
    expect(levelFor(f('g', { impact: 2 }))).toBe('P3');
  });

  it('ICE scores show their inputs on a 1–10 scale', () => {
    expect(iceFor({ impact: 5, confidence: 1, effort: 1 })).toEqual({
      impact: 10,
      confidence: 10,
      ease: 10,
      score: 10,
    });
    expect(iceFor({ impact: 1, confidence: 0, effort: 5 })).toEqual({
      impact: 2,
      confidence: 1,
      ease: 2,
      score: 1.7,
    });
  });
});

describe('buildCroStrategy', () => {
  const findings = [
    f('a'),
    f('b', { effort: 4 }),
    f('c', { status: 'warning', impact: 3, effort: 1 }),
    f('d', { status: 'pass', impact: 5 }),
    f('e', { status: 'not_detectable' }),
    f('s', { category: 'speed', checkId: 'global.lcp' }),
  ];

  it('groups by level, builds the roadmap and tests, and states limits', () => {
    const s = buildCroStrategy({
      findings,
      overallScore: 64,
      counts: counts(findings),
      isLimited: false,
      gated: false,
    });
    expect(s.verdict).toBe('fixable');
    expect(s.byLevel.P0.map((o) => o.finding.id)).toEqual(['a', 's', 'b']);
    expect(s.byLevel.P1.map((o) => o.finding.id)).toEqual(['c']);
    expect(s.roadmap[0]?.items.map((o) => o.finding.id)).toEqual(['a', 's']);
    expect(s.roadmap[1]?.items.map((o) => o.finding.id)).toEqual(['b', 'c']);
    // Speed fixes are shipped, not A/B tested.
    expect(s.tests.map((t) => t.checkId)).not.toContain('global.lcp');
    expect(s.tests[0]?.hypothesis).toBe(
      'If we add a sticky add-to-cart bar on mobile, product-page add-to-cart rate will increase, because shoppers need it to decide.',
    );
    expect(s.strengths.map((x) => x.id)).toEqual(['d']);
    expect(s.limitations[0]).toMatch(/1 of 6 checks could not be verified/);
    expect(s.coverage).toMatchObject({ checked: 6, verifiable: 5 });
  });

  it('refuses to grade when too little was verifiable', () => {
    const nd = [f('a'), ...['b', 'c', 'd'].map((id) => f(id, { status: 'not_detectable' }))];
    const s = buildCroStrategy({
      findings: nd,
      overallScore: 90,
      counts: counts(nd),
      isLimited: false,
      gated: false,
    });
    expect(s.verdict).toBe('unknown');
    expect(s.headline).toMatch(/too few checks/);
  });
});
