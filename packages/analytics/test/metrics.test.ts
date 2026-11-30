import { describe, expect, it } from 'vitest';
import {
  buildAnalyticsSnapshot,
  buildBreakdown,
  buildFunnel,
  buildSeries,
  computeKpis,
  kpiIsGood,
  ratio,
  relativeChange,
  totalsOf,
  type DailyPoint,
  type RawAnalytics,
} from '../src';

const day = (date: string, over: Partial<DailyPoint> = {}): DailyPoint => ({
  date,
  sessions: 1000,
  users: 800,
  engagedSessions: 600,
  productViews: 600,
  addToCarts: 80,
  checkouts: 45,
  orders: 20,
  revenue: 1400,
  ...over,
});

describe('ratio / relativeChange', () => {
  it('never returns NaN or Infinity', () => {
    expect(ratio(5, 0)).toBe(0);
    expect(ratio(0, 0)).toBe(0);
    expect(ratio(Number.NaN, 10)).toBe(0);
    expect(ratio(1, 4)).toBe(0.25);
  });

  it('has no delta without a usable base', () => {
    expect(relativeChange(10, null)).toBeNull();
    expect(relativeChange(10, 0)).toBeNull();
    expect(relativeChange(110, 100)).toBeCloseTo(0.1);
    expect(relativeChange(90, 100)).toBeCloseTo(-0.1);
  });
});

describe('totalsOf', () => {
  it('sums days and derives ratios', () => {
    const t = totalsOf([day('2026-11-01'), day('2026-11-02')]);
    expect(t.sessions).toBe(2000);
    expect(t.orders).toBe(40);
    expect(t.conversionRate).toBeCloseTo(0.02);
    expect(t.aov).toBeCloseTo(70);
    expect(t.addToCartRate).toBeCloseTo(0.08);
    expect(t.cartAbandonmentRate).toBeCloseTo(0.75); // 1 − 40/160
    expect(t.engagementRate).toBeCloseTo(0.6);
    expect(t.bounceRate).toBeCloseTo(0.4);
  });

  it('renders an empty period as zeros', () => {
    const t = totalsOf([]);
    expect(t.sessions).toBe(0);
    expect(t.conversionRate).toBe(0);
    expect(t.aov).toBe(0);
    expect(t.cartAbandonmentRate).toBe(0);
    expect(t.bounceRate).toBe(0);
  });
});

describe('computeKpis', () => {
  it('computes deltas and knows which direction is good', () => {
    const cur = totalsOf([day('2026-11-02', { sessions: 1100, engagedSessions: 770 })]);
    const prev = totalsOf([day('2026-11-01')]);
    const kpis = computeKpis(cur, prev);
    const sessions = kpis.find((k) => k.key === 'sessions');
    const bounce = kpis.find((k) => k.key === 'bounceRate');
    expect(sessions?.delta).toBeCloseTo(0.1);
    expect(sessions && kpiIsGood(sessions)).toBe(true);
    // Bounce fell from 40% to 30%: a negative delta that is good news.
    expect(bounce?.delta).toBeCloseTo(-0.25);
    expect(bounce && kpiIsGood(bounce)).toBe(true);
    expect(kpis.map((k) => k.key)).toHaveLength(9);
  });

  it('has null deltas without comparison', () => {
    const kpis = computeKpis(totalsOf([day('2026-11-01')]), null);
    expect(kpis.every((k) => k.delta === null && k.previous === null)).toBe(true);
    expect(kpiIsGood(kpis[0] ?? { delta: null, goodDirection: 'up' })).toBeNull();
  });
});

describe('buildFunnel', () => {
  it('computes step rates and drop-offs', () => {
    const f = buildFunnel(totalsOf([day('2026-11-01')]));
    expect(f.map((s) => s.count)).toEqual([1000, 600, 80, 45, 20]);
    expect(f[0]?.dropOff).toBe(0);
    expect(f[1]?.rateFromPrevious).toBeCloseTo(0.6);
    expect(f[2]?.dropOff).toBeCloseTo(1 - 80 / 600);
    expect(f[4]?.rateFromStart).toBeCloseTo(0.02);
  });

  it('clamps steps that exceed their predecessor (event over-counting)', () => {
    const f = buildFunnel(totalsOf([day('2026-11-01', { checkouts: 120 })]));
    expect(f[3]?.count).toBe(80);
    expect(f[3]?.dropOff).toBe(0);
    expect(f.every((s) => s.dropOff >= 0)).toBe(true);
  });

  it('handles zero sessions', () => {
    const f = buildFunnel(totalsOf([]));
    expect(f.every((s) => s.count === 0 && Number.isFinite(s.rateFromStart))).toBe(true);
  });
});

describe('buildBreakdown', () => {
  it('computes share, CVR, AOV and bounce and sorts by sessions', () => {
    const rows = buildBreakdown([
      { key: 'a', label: 'A', sessions: 100, orders: 1, revenue: 50 },
      { key: 'b', label: 'B', sessions: 300, orders: 9, revenue: 900, bouncedSessions: 150 },
    ]);
    expect(rows[0]?.key).toBe('b');
    expect(rows[0]?.share).toBeCloseTo(0.75);
    expect(rows[0]?.cvr).toBeCloseTo(0.03);
    expect(rows[0]?.aov).toBeCloseTo(100);
    expect(rows[0]?.bounceRate).toBeCloseTo(0.5);
    expect(rows[1]?.bounceRate).toBeNull();
  });
});

describe('buildSeries', () => {
  it('aligns the comparison period by index', () => {
    const s = buildSeries(
      [day('2026-11-08'), day('2026-11-09')],
      [day('2026-11-06', { sessions: 500 })],
    );
    expect(s[0]?.previousDate).toBe('2026-11-06');
    expect(s[0]?.previousSessions).toBe(500);
    expect(s[1]?.previousSessions).toBeNull();
    expect(s[0]?.conversionRate).toBeCloseTo(0.02);
  });
});

describe('buildAnalyticsSnapshot', () => {
  const raw: RawAnalytics = {
    source: 'ga4',
    currency: 'USD',
    range: { start: '2026-11-08', end: '2026-11-09' },
    compareRange: { start: '2026-11-06', end: '2026-11-07' },
    current: [day('2026-11-08'), day('2026-11-09', { sessions: 1200 })],
    previous: [day('2026-11-06'), day('2026-11-07')],
    landingPages: [],
    products: [],
    channels: [],
    devices: [],
  };

  it('fills every insight even with empty tables', () => {
    const s = buildAnalyticsSnapshot(raw);
    expect(s.kpis).toHaveLength(9);
    for (const text of Object.values(s.insights)) expect(text.length).toBeGreaterThan(10);
    expect(s.insights.landingPages).toMatch(/not enough/i);
  });

  it('treats an empty previous period as no comparison', () => {
    const s = buildAnalyticsSnapshot({ ...raw, previous: [] });
    expect(s.previousTotals).toBeNull();
  });
});
