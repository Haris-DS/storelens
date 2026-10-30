import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOURS_BY_EFFORT,
  ExperimentPlanSchema,
  InsightSchema,
  RevenueEstimateSchema,
  StoreMetricsInputSchema,
  UpliftRangeSchema,
  hoursForCheck,
} from '../src/index';

describe('UpliftRangeSchema (B1)', () => {
  const source = { url: 'https://example.org/study', note: 'Example study, 2024: +2–5% CR' };
  it('requires a source and low <= high', () => {
    expect(
      UpliftRangeSchema.safeParse({ metric: 'conversion_rate', low: 0.02, high: 0.05, source })
        .success,
    ).toBe(true);
    expect(
      UpliftRangeSchema.safeParse({ metric: 'conversion_rate', low: 0.05, high: 0.02, source })
        .success,
    ).toBe(false);
    expect(UpliftRangeSchema.safeParse({ metric: 'aov', low: 0.02, high: 0.05 }).success).toBe(
      false,
    );
  });
});

describe('hoursForCheck (B3)', () => {
  it('uses the declared estimate, else the effort table', () => {
    expect(hoursForCheck({ defaultEffort: 3, hoursEstimate: 2 })).toBe(2);
    expect(hoursForCheck({ defaultEffort: 3 })).toBe(DEFAULT_HOURS_BY_EFFORT[3]);
    expect(hoursForCheck({ defaultEffort: 5 })).toBe(16);
  });
});

describe('StoreMetricsInputSchema (B1)', () => {
  it('accepts realistic inputs and rejects percentages given as whole numbers', () => {
    expect(
      StoreMetricsInputSchema.safeParse({
        monthlySessions: 42_000,
        conversionRate: 0.018,
        aov: 64.5,
        currency: 'USD',
      }).success,
    ).toBe(true);
    // 1.8 would mean 180% — the UI converts "1.8%" to 0.018 before validation.
    expect(
      StoreMetricsInputSchema.safeParse({
        monthlySessions: 42_000,
        conversionRate: 1.8,
        aov: 64.5,
        currency: 'USD',
      }).success,
    ).toBe(false);
    expect(
      StoreMetricsInputSchema.safeParse({
        monthlySessions: 42_000,
        conversionRate: 0.018,
        aov: 64.5,
        currency: 'usd',
      }).success,
    ).toBe(false);
  });
});

describe('RevenueEstimateSchema (B1)', () => {
  it('carries inputs, uplift and source so the number can be audited', () => {
    const parsed = RevenueEstimateSchema.safeParse({
      currency: 'USD',
      lowMonthly: 120,
      highMonthly: 480,
      metric: 'conversion_rate',
      inputs: { monthlySessions: 42_000, conversionRate: 0.018, aov: 64.5, source: 'manual' },
      uplift: { low: 0.02, high: 0.08 },
      source: { url: 'https://example.org/study', note: 'Example study' },
      assumptions: ['Uplift applies to all sessions equally.'],
    });
    expect(parsed.success).toBe(true);
    expect(RevenueEstimateSchema.safeParse({ currency: 'USD', lowMonthly: 1 }).success).toBe(false);
  });
});

describe('InsightSchema (A1/A2/A4/A8)', () => {
  const evidence = {
    pageType: 'product',
    device: 'mobile',
    pageUrl: 'https://example.com/products/x',
    crop: { x: 0, y: 400, w: 390, h: 120 },
  };
  it('accepts a design insight with a region and rejects one without evidence', () => {
    const ok = InsightSchema.safeParse({
      kind: 'design',
      severity: 'high',
      title: 'Add-to-cart button has low contrast',
      body: {
        kind: 'design',
        principle: 'cta',
        observation: 'The button is light grey on a white card.',
        suggestion: 'Use the brand accent colour and white text.',
      },
      evidence: [evidence],
    });
    expect(ok.success).toBe(true);
    expect(
      InsightSchema.safeParse({
        kind: 'design',
        severity: 'high',
        title: 'x',
        body: { kind: 'design', principle: 'cta', observation: 'o', suggestion: 's' },
        evidence: [],
      }).success,
    ).toBe(false);
  });
  it('discriminates copy insights by kind and bounds variants', () => {
    const copy = {
      kind: 'copy',
      severity: 'medium',
      title: 'Headline describes the product, not the benefit',
      body: {
        kind: 'copy',
        element: 'headline',
        original: 'Organic cotton hoodie',
        issues: ['Names the material, not what the customer gets.'],
        variants: [{ text: 'Stay warm in organic cotton', rationale: 'Leads with the benefit.' }],
      },
      evidence: [{ ...evidence, quote: 'Organic cotton hoodie' }],
    };
    expect(InsightSchema.safeParse(copy).success).toBe(true);
    expect(
      InsightSchema.safeParse({
        ...copy,
        body: { ...copy.body, variants: new Array(4).fill(copy.body.variants[0]) },
      }).success,
    ).toBe(false);
    // body.kind must match the declared discriminator shape
    expect(
      InsightSchema.safeParse({ ...copy, body: { kind: 'design', principle: 'cta' } }).success,
    ).toBe(false);
  });
});

describe('ExperimentPlanSchema (B2)', () => {
  const plan = {
    hypothesis:
      'If we show a free-shipping progress bar in the cart, AOV increases because shoppers add items to reach the threshold.',
    pageType: 'cart',
    devices: ['mobile', 'desktop'],
    variants: [
      { key: 'control', name: 'Current cart', description: 'No progress bar.' },
      { key: 'progress-bar', name: 'Progress bar', description: 'Bar under the cart title.' },
    ],
    primaryMetric: 'aov',
    guardrailMetrics: ['conversion_rate'],
    ice: { impact: 8, confidence: 6, ease: 7 },
    sourceFindingIds: ['f1'],
    sourceInsightIds: [],
  };
  it('requires a control variant and applies statistical defaults', () => {
    expect(ExperimentPlanSchema.safeParse(plan).success).toBe(true);
    expect(
      ExperimentPlanSchema.safeParse({ ...plan, variants: [plan.variants[1], plan.variants[1]] })
        .success,
    ).toBe(false);
    const sized = ExperimentPlanSchema.parse({
      ...plan,
      sizing: {
        inputs: { baselineRate: 0.02, minimumDetectableEffect: 0.1, dailyTraffic: 1500 },
        sampleSizePerVariant: 78_000,
        estimatedDays: 52,
      },
    });
    expect(sized.sizing?.inputs.alpha).toBe(0.05);
    expect(sized.sizing?.inputs.power).toBe(0.8);
  });
});
