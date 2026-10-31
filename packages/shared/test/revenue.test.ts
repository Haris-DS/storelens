import { describe, expect, it } from 'vitest';
import {
  RevenueEstimateSchema,
  estimateFindingRevenue,
  formatMoneyRange,
  formatPercent,
  monthlyRevenue,
  totalRevenueRange,
} from '../src/index';

const metrics = {
  monthlySessions: 50_000,
  conversionRate: 0.02,
  aov: 80,
  currency: 'USD',
  source: 'manual' as const,
};
const uplift = {
  metric: 'conversion_rate' as const,
  low: 0.05,
  high: 0.1,
  source: { url: 'https://example.org/study', note: 'Example study: +5–10% CR' },
};

describe('revenue estimator (B1)', () => {
  it('computes baseline revenue = sessions × CR × AOV', () => {
    expect(monthlyRevenue(metrics)).toBe(80_000);
  });

  it('scales the baseline by the sourced uplift range and keeps every input', () => {
    const e = estimateFindingRevenue({ metrics, uplift });
    expect(e.lowMonthly).toBe(4_000);
    expect(e.highMonthly).toBe(8_000);
    expect(e.inputs).toEqual({
      monthlySessions: 50_000,
      conversionRate: 0.02,
      aov: 80,
      source: 'manual',
    });
    expect(e.source.url).toBe(uplift.source.url);
    expect(e.assumptions.join(' ')).toMatch(/not forecasts/);
    expect(RevenueEstimateSchema.safeParse(e).success).toBe(true);
  });

  it('treats AOV uplift the same way but words it as AOV', () => {
    const e = estimateFindingRevenue({ metrics, uplift: { ...uplift, metric: 'aov' } });
    expect(e.lowMonthly).toBe(4_000);
    expect(e.assumptions[1]).toMatch(/average order value/);
  });

  it('sums ranges for the report total', () => {
    expect(
      totalRevenueRange([
        { lowMonthly: 100.5, highMonthly: 200 },
        { lowMonthly: 50, highMonthly: 75.25 },
      ]),
    ).toEqual({ lowMonthly: 150.5, highMonthly: 275.25 });
    expect(totalRevenueRange([])).toEqual({ lowMonthly: 0, highMonthly: 0 });
  });

  it('formats percentages and compact money ranges', () => {
    expect(formatPercent(0.02)).toBe('2%');
    expect(formatPercent(0.0175)).toBe('1.8%');
    expect(formatMoneyRange(1200, 4800, 'USD')).toBe('$1.2K–$4.8K');
  });
});
