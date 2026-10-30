import { z } from 'zod';
import { CurrencyCodeSchema, MetricsSourceSchema, UpliftMetricSchema } from './common';

/**
 * Store traffic & sales inputs for the revenue estimator (B1). Entered by the merchant
 * (source `manual`) or synced from the Shopify app (source `shopify`, Release 2.1).
 * Without a row, the report shows no revenue numbers at all — never a guess.
 */
export const StoreMetricsInputSchema = z.object({
  /** Sessions per month across the store. */
  monthlySessions: z.number().int().min(1).max(1_000_000_000),
  /** Conversion rate as a fraction, 0.021 = 2.1%. */
  conversionRate: z.number().gt(0).lt(1),
  /** Average order value in the store currency's major unit. */
  aov: z.number().gt(0).max(1_000_000),
  currency: CurrencyCodeSchema,
});
export type StoreMetricsInput = z.infer<typeof StoreMetricsInputSchema>;

export const StoreMetricsSchema = StoreMetricsInputSchema.extend({
  source: MetricsSourceSchema,
  updatedAt: z.iso.datetime({ offset: true }),
});
export type StoreMetrics = z.infer<typeof StoreMetricsSchema>;

/**
 * Stored on `Finding.estimatedRevenueImpact`. Everything the merchant needs to audit the
 * number: the inputs, the uplift range and where the range comes from.
 */
export const RevenueEstimateSchema = z.object({
  currency: CurrencyCodeSchema,
  /** Monthly revenue range, major units, low <= high. */
  lowMonthly: z.number().min(0),
  highMonthly: z.number().min(0),
  metric: UpliftMetricSchema,
  inputs: z.object({
    monthlySessions: z.number().int().min(0),
    conversionRate: z.number().min(0).max(1),
    aov: z.number().min(0),
    source: MetricsSourceSchema,
  }),
  uplift: z.object({ low: z.number().min(0), high: z.number().min(0) }),
  source: z.object({ url: z.url(), note: z.string().min(1).max(300) }),
  /** Plain-language assumptions shown next to the range. */
  assumptions: z.array(z.string().min(1).max(300)).min(1).max(6),
});
export type RevenueEstimate = z.infer<typeof RevenueEstimateSchema>;
