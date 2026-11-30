import { describe, expect, it } from 'vitest';
import {
  allocate,
  buildAnalyticsSnapshot,
  buildDemographicsSnapshot,
  demoAnalytics,
  demoDay,
  demoDemographics,
  segmentCallouts,
  weakestRecommendation,
  type SegmentRow,
} from '../src';

const RANGE = { start: '2026-11-02', end: '2026-11-29' };

describe('demo provider', () => {
  it('is deterministic per (seed, date) regardless of range', () => {
    expect(demoDay('store-1', '2026-11-10')).toEqual(demoDay('store-1', '2026-11-10'));
    const a = demoAnalytics({ seed: 'store-1', range: RANGE, compare: false });
    const b = demoAnalytics({
      seed: 'store-1',
      range: { start: '2026-11-10', end: '2026-11-12' },
      compare: false,
    });
    expect(a.current.find((d) => d.date === '2026-11-10')).toEqual(b.current[0]);
  });

  it('differs between stores', () => {
    expect(demoDay('store-1', '2026-11-10')).not.toEqual(demoDay('store-2', '2026-11-10'));
  });

  it('produces realistic store metrics', () => {
    const s = buildAnalyticsSnapshot(demoAnalytics({ seed: 'demo', range: RANGE, compare: true }));
    expect(s.source).toBe('demo');
    expect(s.totals.conversionRate).toBeGreaterThan(0.01);
    expect(s.totals.conversionRate).toBeLessThan(0.04);
    expect(s.totals.aov).toBeGreaterThan(40);
    expect(s.totals.aov).toBeLessThan(110);
    expect(s.previousTotals).not.toBeNull();
    const mobile = s.devices.find((d) => d.key === 'mobile');
    expect(mobile?.share).toBeGreaterThan(0.6);
  });

  it('breakdown rows add up to the period totals', () => {
    const s = buildAnalyticsSnapshot(demoAnalytics({ seed: 'demo', range: RANGE, compare: false }));
    for (const table of [s.channels, s.devices, s.landingPages]) {
      expect(table.reduce((a, r) => a + r.sessions, 0)).toBe(s.totals.sessions);
      expect(table.reduce((a, r) => a + r.orders, 0)).toBe(s.totals.orders);
      expect(table.reduce((a, r) => a + r.revenue, 0)).toBeCloseTo(s.totals.revenue, 0);
    }
  });

  it('writes concrete insights from the data', () => {
    const s = buildAnalyticsSnapshot(demoAnalytics({ seed: 'demo', range: RANGE, compare: true }));
    expect(s.insights.funnel).toMatch(/^Biggest leak: .+ → .+, where \d+% drop off/);
    expect(s.insights.devices).toMatch(
      /Mobile brings \d+% of sessions and converts \d+% below desktop/,
    );
    expect(s.insights.landingPages).toMatch(/how-to-layer/);
    expect(s.insights.products).toMatch(/Waxed Canvas Jacket/);
    expect(s.insights.revenue).toMatch(/revenue/);
  });
});

describe('allocate', () => {
  it('returns no rows for no specs and survives zero totals', () => {
    expect(allocate({ sessions: 10, orders: 1, revenue: 5, bounceRate: 0.4 }, [], 's')).toEqual([]);
    const rows = allocate(
      { sessions: 0, orders: 0, revenue: 0, bounceRate: 0 },
      [{ key: 'a', label: 'A', share: 1, cvr: 1 }],
      's',
    );
    expect(rows[0]).toMatchObject({ sessions: 0, orders: 0, revenue: 0 });
  });
});

const seg = (over: Partial<SegmentRow>): SegmentRow => ({
  key: 'k',
  label: 'Segment',
  sessions: 1000,
  share: 0.1,
  orders: 20,
  revenue: 1400,
  cvr: 0.02,
  aov: 70,
  bounceRate: null,
  parts: {},
  cvrVsAverage: 0,
  ...over,
});

describe('segment callouts', () => {
  it('ignores segments too small to be meaningful', () => {
    const rows = [
      seg({ key: 'a', cvr: 0.03 }),
      seg({ key: 'b', cvr: 0.01 }),
      seg({ key: 'tiny', cvr: 0.2, sessions: 50, share: 0.005 }),
    ];
    const { best, weakest } = segmentCallouts(rows, 0.02, 'USD');
    expect(best?.segment.key).toBe('a');
    expect(weakest?.segment.key).toBe('b');
  });

  it('returns nothing with fewer than two eligible segments', () => {
    expect(segmentCallouts([seg({})], 0.02, 'USD')).toEqual({ best: null, weakest: null });
    expect(segmentCallouts([seg({ key: 'a' }), seg({ key: 'b' })], 0, 'USD').best).toBeNull();
  });

  it('recommends mobile fixes for a weak mobile segment', () => {
    const text = weakestRecommendation(
      seg({
        label: 'Mobile · 25–34',
        cvr: 0.012,
        cvrVsAverage: -0.4,
        parts: { device: 'mobile', age: '25-34' },
      }),
      0.02,
    );
    expect(text).toBe(
      'Mobile · 25–34 converts 40% below the site average (1.20% vs 2.00%): add a sticky add-to-cart bar and express pay (Shop Pay / Apple Pay) on mobile.',
    );
  });

  it('demo demographics yields a best and weakest segment with recommendations', () => {
    const d = buildDemographicsSnapshot(demoDemographics({ seed: 'demo', range: RANGE }));
    expect(d.best?.segment.cvr).toBeGreaterThan(d.siteCvr);
    expect(d.weakest?.segment.cvr).toBeLessThan(d.siteCvr);
    expect(d.weakest?.recommendation).toMatch(/below the site average/);
    expect(d.dimensions.age?.length).toBe(6);
    expect(d.insights.country).toMatch(/United States is the largest country/);
    // "Other" holds the most region sessions but is never ranked first or named.
    expect(d.dimensions.region?.at(-1)?.key).toBe('other');
    expect(d.insights.region).not.toMatch(/^Other/);
  });
});
