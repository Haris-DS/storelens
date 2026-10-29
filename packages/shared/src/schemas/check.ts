import { z } from 'zod';
import { LIMITS } from '../constants.js';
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
  PageTypeSchema,
} from './common.js';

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
});
export type FixGuide = z.infer<typeof FixGuideSchema>;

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
});
export type CheckDefinitionMeta = z.infer<typeof CheckDefinitionMetaSchema>;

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
  })
  .refine((r) => r.status === 'not_detectable' || r.evidence.length > 0, {
    message: 'pass/fail/warning results must include at least one piece of evidence',
    path: ['evidence'],
  });
export type CheckResult = z.infer<typeof CheckResultSchema>;
