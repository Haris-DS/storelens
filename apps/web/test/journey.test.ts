import { describe, expect, it } from 'vitest';
import type { FindingView } from '@storelens/shared';
import { buildJourney, type PageRowLike } from '@/lib/journey';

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

const shot = (name: string) => ({
  key: name,
  url: `https://cdn.test/${name}.webp`,
  width: 780,
  height: 1688,
  scale: 2,
});

const pages: PageRowLike[] = [
  {
    pageType: 'product',
    device: 'desktop',
    url: 'https://s.test/products/a',
    finalUrl: null,
    screenshotUrls: { aboveFold: shot('pd'), fullPage: null },
    metrics: {},
  },
  {
    pageType: 'product',
    device: 'mobile',
    url: 'https://s.test/products/a',
    finalUrl: null,
    screenshotUrls: { aboveFold: shot('pm'), fullPage: null },
    metrics: { loadTimeMs: 3200, overlays: { atcCoveredBy: { kind: 'chat', label: 'Chat' } } },
  },
  {
    pageType: 'home',
    device: 'mobile',
    url: 'https://s.test/',
    finalUrl: 'https://s.test/',
    screenshotUrls: { aboveFold: null, fullPage: null },
    metrics: {
      overlays: {
        watchedMs: 8000,
        popups: [
          {
            kind: 'discount',
            appearedAfterMs: 1200,
            coverage: 0.8,
            text: '10% off',
            hasOffer: true,
            hasEmailInput: true,
            screenshot: shot('popup'),
          },
        ],
      },
    },
  },
];

describe('buildJourney', () => {
  const findings = [
    f(1),
    f(2, { status: 'warning', impact: 5 }),
    f(3, { status: 'pass' }),
    f(4, { checkId: 'global.popup_timing', pageType: 'home' }),
    f(5, { category: 'speed' }),
    f(6, {
      checkId: 'global.analytics_ga4',
      category: 'measurement',
      pageType: 'home',
      status: 'fail',
      summary: 'No GA4',
    }),
  ];
  it('orders steps as a shopper walks, prefers mobile, reads popups and ATC cover', () => {
    const j = buildJourney({ pages, allFindings: findings, visibleFindings: findings });
    expect(j.steps.map((s) => s.key)).toEqual(['home', 'product']);
    const [home, product] = j.steps;
    expect(home?.popups[0]).toMatchObject({ kind: 'discount', appearedAfterMs: 1200 });
    expect(home?.popups[0]?.screenshotUrl).toBe('https://cdn.test/popup.webp');
    expect(product?.device).toBe('mobile');
    expect(product?.screenshot).toEqual({
      url: 'https://cdn.test/pm.webp',
      width: 390,
      height: 844,
    });
    expect(product?.atcCoveredBy).toBe('Chat');
    // Fails before warnings; passes, store-wide and speed checks excluded.
    expect(product?.friction.map((x) => x.checkId)).toEqual(['pdp.check_1', 'pdp.check_2']);
    expect(home?.friction).toEqual([]);
  });
  it('counts friction the viewer cannot see instead of listing it', () => {
    const j = buildJourney({ pages, allFindings: findings, visibleFindings: [findings[0]!] });
    const product = j.steps.find((s) => s.key === 'product');
    expect(product?.friction).toHaveLength(1);
    expect(product?.hiddenFriction).toBe(1);
  });
  it('reports measurement status from the measurement checks', () => {
    const j = buildJourney({ pages, allFindings: findings, visibleFindings: findings });
    expect(j.measurement.find((m) => m.key === 'ga4')).toMatchObject({
      status: 'no',
      detail: 'No GA4',
    });
    expect(j.measurement.find((m) => m.key === 'testing')?.status).toBe('unknown');
  });
});
