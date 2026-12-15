import { z } from 'zod';
import { LIMITS } from '../constants';
import {
  BoxSchema,
  CheckAppliesToSchema,
  CheckCategorySchema,
  CheckMethodSchema,
  CheckTagSchema,
  ConfidenceSchema,
  DeviceSchema,
  EffortSchema,
  FindingStatusSchema,
  ImpactSchema,
  OwnerTypeSchema,
  PageTypeSchema,
  UpliftMetricSchema,
} from './common';

/** Check ids are `<area>.<snake_name>`, e.g. `pdp.sticky_atc`. */
export const CheckIdSchema = z
  .string()
  .regex(/^[a-z]+\.[a-z0-9_]+$/, 'check id must look like area.snake_name');

/**
 * Evidence attached to a finding. Every non-`not_detectable` finding needs at least one.
 * `note` is always merchant-readable plain language.
 */
export const EvidenceSchema = z.object({
  kind: z.enum(['element', 'metric', 'text', 'screenshot', 'network', 'note']),
  pageType: PageTypeSchema,
  device: DeviceSchema.optional(),
  pageUrl: z.url(),
  /** Unique CSS selector of the element this evidence points at. */
  selector: z.string().max(1000).optional(),
  /** Quoted text from the page, truncated. */
  text: z.string().max(LIMITS.evidenceTextChars).optional(),
  /** Crop rectangle in CSS px on the full-page screenshot of (pageType, device). */
  crop: BoxSchema.optional(),
  /** Public URL of the rendered crop with highlight (filled in by the worker after upload). */
  screenshotUrl: z.url().optional(),
  metric: z
    .object({
      name: z.string().max(100),
      value: z.number(),
      unit: z.string().max(20).optional(),
      threshold: z.number().optional(),
      comparator: z.enum(['<', '<=', '>', '>=']).optional(),
    })
    .optional(),
  note: z.string().min(1).max(500),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

/**
 * Fix guide template stored with each check (PRD §5). Strings may contain `{{var}}` or
 * `{{var|fallback}}` placeholders rendered with store-specific values (ADR-006).
 */
export const FixGuideSchema = z.object({
  /** What to change — one or two sentences. */
  what: z.string().min(1).max(600),
  /** Why it matters for conversion / AOV — plain language. */
  why: z.string().min(1).max(800),
  /** Ordered step-by-step instructions in Shopify admin / theme editor. */
  steps: z.array(z.string().min(1).max(600)).min(1).max(15),
  /** Free / no-app way to achieve it. */
  freeOption: z.string().min(1).max(800),
  /** App-category based option; no paid endorsements. */
  appOption: z.string().min(1).max(800),
  /** How to measure success. */
  measure: z.string().min(1).max(800),
  /**
   * `everyone`: the fix has to reach all shoppers at once, such as stating a charge they agree to.
   * The report then never suggests an A/B test, which would keep the problem for half of them.
   */
  rollout: z.literal('everyone').optional(),
});
export type FixGuide = z.infer<typeof FixGuideSchema>;

/**
 * Published relative uplift range a fix is associated with (B1 revenue estimator). Ranges are
 * never shown without their source; a check without an uplift range simply has no estimate.
 */
export const UpliftRangeSchema = z
  .object({
    metric: UpliftMetricSchema,
    /** Relative change, e.g. 0.02 = +2%. */
    low: z.number().min(0).max(5),
    high: z.number().min(0).max(5),
    source: z.object({
      url: z.url(),
      /** Who measured what, in one sentence, e.g. "Baymard, 2024: 18% abandon over unclear shipping costs". */
      note: z.string().min(1).max(300),
    }),
  })
  .refine((r) => r.low <= r.high, { message: 'low must be <= high', path: ['high'] });
export type UpliftRange = z.infer<typeof UpliftRangeSchema>;

/** Static metadata every check declares (mirrors the `CheckDefinition` table). */
export const CheckDefinitionMetaSchema = z.object({
  id: CheckIdSchema,
  category: CheckCategorySchema,
  /** The page the check primarily inspects; store-level checks use 'home'. */
  pageType: PageTypeSchema,
  /** Devices whose captures the check inspects; evidence references one of them. */
  devices: z.array(DeviceSchema).min(1),
  method: CheckMethodSchema,
  appliesTo: z.array(CheckAppliesToSchema).min(1),
  tags: z.array(CheckTagSchema),
  defaultImpact: ImpactSchema,
  defaultEffort: EffortSchema,
  version: z.number().int().min(1),
  /** Merchant-facing title, e.g. "Sticky add-to-cart on mobile". */
  title: z.string().min(1).max(120),
  /** One sentence: why it matters. */
  whyItMatters: z.string().min(1).max(400),
  fixGuide: FixGuideSchema,
  /** Phase 2 (B1): optional sourced uplift range used for revenue estimates. */
  uplift: UpliftRangeSchema.optional(),
  /** Phase 2 (B3): who usually implements the fix. Defaults to the merchant. */
  ownerType: OwnerTypeSchema.default('merchant'),
  /** Phase 2 (B3): typical implementation time in hours; defaults from effort when omitted. */
  hoursEstimate: z.number().min(0.25).max(80).optional(),
});
export type CheckDefinitionMeta = z.infer<typeof CheckDefinitionMetaSchema>;
/** What a check author writes (defaults such as `ownerType` may be omitted). */
export type CheckDefinitionMetaInput = z.input<typeof CheckDefinitionMetaSchema>;

/** Default hours per effort level (1–5) when a check does not declare `hoursEstimate`. */
export const DEFAULT_HOURS_BY_EFFORT: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 0.5,
  2: 1.5,
  3: 4,
  4: 8,
  5: 16,
};

export function hoursForCheck(
  meta: Pick<CheckDefinitionMeta, 'hoursEstimate' | 'defaultEffort'>,
): number {
  return meta.hoursEstimate ?? DEFAULT_HOURS_BY_EFFORT[meta.defaultEffort as 1 | 2 | 3 | 4 | 5];
}

/**
 * Title, reason and guide for one kind of result, when the check's standard ones would give the
 * merchant the wrong advice. They replace the standard texts everywhere the finding is shown.
 */
export const CheckAdviceSchema = CheckDefinitionMetaSchema.pick({
  title: true,
  whyItMatters: true,
  fixGuide: true,
});
export type CheckAdvice = z.infer<typeof CheckAdviceSchema>;

/** The output of a check's `evaluate()` (before scoring/persistence). */
export const CheckResultSchema = z
  .object({
    status: FindingStatusSchema,
    confidence: ConfidenceSchema,
    evidence: z.array(EvidenceSchema).max(20),
    /** Override defaults when the specific situation warrants it. */
    impact: ImpactSchema.optional(),
    effort: EffortSchema.optional(),
    /** One-line, merchant-facing summary of what was found (shown under the title). */
    summary: z.string().max(300).optional(),
    /** Variables for fix-guide template rendering, e.g. { productName: 'Blue Hoodie' }. */
    vars: z.record(z.string().max(50), z.string().max(300)).optional(),
    advice: CheckAdviceSchema.optional(),
  })
  .refine((r) => r.status === 'not_detectable' || r.evidence.length > 0, {
    message: 'pass/fail/warning results must include at least one piece of evidence',
    path: ['evidence'],
  });
export type CheckResult = z.infer<typeof CheckResultSchema>;
