import { describe, expect, it } from 'vitest';
import {
  RevenueEstimateSchema,
  estimateFindingRevenue,
  formatMoneyRange,
  formatPercent,
  metricsInUsd,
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

describe('revenue estimates in US dollars (ADR-017)', () => {
  // 1 USD = 0.64 GBP (synthetic rate).
  const rates = { date: '2026-12-07', perUsd: { USD: 1, GBP: 0.64 } };
  const gbp = { ...metrics, aov: 64, currency: 'GBP' };

  it('converts the AOV, keeps the other inputs, and says it converted', () => {
    const { metrics: usd, convertedFrom } = metricsInUsd(gbp, rates);
    expect(usd).toMatchObject({ aov: 100, currency: 'USD', monthlySessions: 50_000 });
    expect(convertedFrom).toEqual({ currency: 'GBP', aov: 64 });
    expect(gbp.currency).toBe('GBP'); // the merchant's own inputs are untouched

    const e = estimateFindingRevenue({ metrics: usd, uplift, convertedFrom });
    // 50,000 × 2% × $100 = $100,000 a month; 5–10% of it.
    expect(e).toMatchObject({ currency: 'USD', lowMonthly: 5000, highMonthly: 10_000 });
    expect(e.assumptions[0]).toBe(
      // Intl separates an ISO code from the number with a no-break space.
      'Baseline: 50,000 sessions/month × 2% conversion × $100.00 AOV (≈ converted from GBP\u00a064.00).',
    );
    expect(RevenueEstimateSchema.safeParse(e).success).toBe(true);
  });

  it('leaves dollars alone, and shows the ISO code (never the sign) when there is no rate', () => {
    expect(metricsInUsd(metrics, rates)).toEqual({ metrics, convertedFrom: null });
    const { metrics: kept, convertedFrom } = metricsInUsd(gbp, null);
    expect(kept).toBe(gbp);
    expect(convertedFrom).toBeNull();
    const e = estimateFindingRevenue({ metrics: kept, uplift });
    expect(e.currency).toBe('GBP');
    expect(e.assumptions[0]).toMatch(/× GBP\s64\.00 AOV\.$/u);
    expect(formatMoneyRange(1200, 4800, 'GBP')).toMatch(/^GBP\s1\.2K–GBP\s4\.8K$/u);
    expect(`${e.assumptions[0]} ${formatMoneyRange(1, 2, 'GBP')}`).not.toMatch(/£/u);
  });
});
