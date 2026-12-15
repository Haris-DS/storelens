import { z } from 'zod';
import { EXPERIMENT_DEFAULTS } from '../constants';
import {
  CurrencyCodeSchema,
  DeviceSchema,
  ExperimentMetricSchema,
  ExperimentStatusSchema,
  PageTypeSchema,
} from './common';
import { StoreMetricsInputSchema } from './metrics';

/**
 * Experiment backlog (B2): split-test plans derived from findings and insights. The plan is
 * what a merchant hands to Shoplift/Intelligems/Convert today and what the split-testing
 * engine runs natively in Release 3.0.
 */

export const ExperimentVariantSchema = z.object({
  /** "control" for the current state. */
  key: z.string().regex(/^[a-z][a-z0-9_-]{0,30}$/, 'variant key must be a short slug'),
  name: z.string().min(1).max(80),
  /** What the visitor sees in this variant. */
  description: z.string().min(1).max(600),
  /** Copy text when the variant is a copy change (from an A2 variant). */
  copyText: z.string().max(600).optional(),
});
export type ExperimentVariant = z.infer<typeof ExperimentVariantSchema>;

/** ICE prioritisation, each 1–10. */
export const IceScoreSchema = z.object({
  impact: z.number().int().min(1).max(10),
  confidence: z.number().int().min(1).max(10),
  ease: z.number().int().min(1).max(10),
});
export type IceScore = z.infer<typeof IceScoreSchema>;

/** Inputs of the two-proportion sample-size calculation; all shown to the merchant. */
export const SampleSizeInputsSchema = z.object({
  /** Baseline rate of the primary metric as a fraction (e.g. 0.021). */
  baselineRate: z.number().gt(0).lt(1),
  /** Minimum detectable relative effect, e.g. 0.1 = +10%. */
  minimumDetectableEffect: z.number().gt(0).max(2),
  alpha: z.number().gt(0).lt(1).default(EXPERIMENT_DEFAULTS.alpha),
  power: z.number().gt(0).lt(1).default(EXPERIMENT_DEFAULTS.power),
  /** Daily visitors reaching the page under test. */
  dailyTraffic: z.number().int().min(1),
});
export type SampleSizeInputs = z.infer<typeof SampleSizeInputsSchema>;

export const ExperimentPlanSchema = z
  .object({
    /** "If we <change>, then <metric> improves because <reason>." */
    hypothesis: z.string().min(1).max(600),
    pageType: PageTypeSchema,
    devices: z.array(DeviceSchema).min(1),
    variants: z.array(ExperimentVariantSchema).min(2).max(4),
    primaryMetric: ExperimentMetricSchema,
    /** Metrics that must not get worse. */
    guardrailMetrics: z.array(ExperimentMetricSchema).max(3),
    ice: IceScoreSchema,
    /** Present when store metrics exist; otherwise the UI asks for them. */
    sizing: z
      .object({
        inputs: SampleSizeInputsSchema,
        sampleSizePerVariant: z.number().int().min(1),
        estimatedDays: z.number().int().min(1),
      })
      .optional(),
    /** Finding ids and insight ids that motivated the test. */
    sourceFindingIds: z.array(z.string()).max(10),
    sourceInsightIds: z.array(z.string()).max(10),
  })
  .refine((p) => p.variants.some((v) => v.key === 'control'), {
    message: 'one variant must be the control',
    path: ['variants'],
  });
export type ExperimentPlan = z.infer<typeof ExperimentPlanSchema>;

/**
 * "Estimate this experiment": the merchant's own what-if for one test. The target is their
 * assumption, never a study's range, and nothing here is stored.
 */
export const ExperimentScenarioSchema = z.object({
  /** Sessions a month that would see the test, not the whole store's. */
  eligibleSessions: StoreMetricsInputSchema.shape.monthlySessions,
  /** Orders per eligible session today, as a fraction (0.02 = 2%). */
  baselineRate: StoreMetricsInputSchema.shape.conversionRate,
  /** The rate the merchant assumes the change would reach; may be equal or lower. */
  targetRate: z.number().min(0).lt(1),
  /** Value of a first order, in the currency's major unit. */
  aov: StoreMetricsInputSchema.shape.aov,
  currency: CurrencyCodeSchema,
});
export type ExperimentScenario = z.infer<typeof ExperimentScenarioSchema>;

export const ExperimentStatusUpdateSchema = z.object({
  status: ExperimentStatusSchema,
  /** e.g. "Shoplift" when run with an external tool. */
  externalTool: z.string().max(60).optional(),
  notes: z.string().max(1000).optional(),
});
export type ExperimentStatusUpdate = z.infer<typeof ExperimentStatusUpdateSchema>;
