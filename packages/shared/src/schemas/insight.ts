import { z } from 'zod';
import { LIMITS } from '../constants';
import {
  BoxSchema,
  CopyElementSchema,
  DesignPrincipleSchema,
  DeviceSchema,
  InsightKindSchema,
  InsightSeveritySchema,
  PageTypeSchema,
  TrustTopicSchema,
} from './common';

/**
 * Insights are the Phase 2 "review" outputs that sit next to findings: design & UX review
 * (A1), copy review with variants (A2), app & script bloat (A4), trust & policy content (A8).
 * The same evidence rule applies as for findings: an insight without evidence is dropped by
 * the worker before persistence.
 */

export const InsightEvidenceSchema = z.object({
  pageType: PageTypeSchema,
  device: DeviceSchema.optional(),
  pageUrl: z.url(),
  /** Region on the (pageType, device) screenshot that the insight is about. */
  crop: BoxSchema.optional(),
  /** Public URL of the rendered crop (set by the worker after upload). */
  screenshotUrl: z.url().optional(),
  /** Quoted page text, truncated. */
  quote: z.string().max(LIMITS.evidenceTextChars).optional(),
  selector: z.string().max(1000).optional(),
});
export type InsightEvidence = z.infer<typeof InsightEvidenceSchema>;

/** A1 — one observation from the vision review. */
export const DesignInsightBodySchema = z.object({
  kind: z.literal('design'),
  principle: DesignPrincipleSchema,
  /** What is on screen, factual ("The add-to-cart button is grey on a grey card"). */
  observation: z.string().min(1).max(400),
  /** One concrete change. */
  suggestion: z.string().min(1).max(400),
});

export const CopyVariantSchema = z.object({
  text: z.string().min(1).max(600),
  rationale: z.string().min(1).max(300),
});

/** A2 — copy issues for one element with rewrite variants built only from page facts. */
export const CopyInsightBodySchema = z.object({
  kind: z.literal('copy'),
  element: CopyElementSchema,
  original: z.string().min(1).max(1000),
  issues: z.array(z.string().min(1).max(300)).min(1).max(5),
  variants: z.array(CopyVariantSchema).min(1).max(3),
});

export const DetectedScriptSchema = z.object({
  /** App or vendor name when known, else the script host. */
  name: z.string().min(1).max(120),
  host: z.string().min(1).max(253),
  category: z.string().max(60).optional(),
  transferBytes: z.number().int().min(0),
  requestCount: z.number().int().min(0),
  /** Page types on which the script loaded. */
  pagesAffected: z.array(PageTypeSchema).min(1),
  recommendation: z.enum(['keep', 'defer', 'review', 'remove_candidate']),
  reason: z.string().min(1).max(300),
});

/** A4 — third-party script and app weight across the captured pages. */
export const AppBloatInsightBodySchema = z.object({
  kind: z.literal('app_bloat'),
  totalThirdPartyBytes: z.number().int().min(0),
  totalThirdPartyRequests: z.number().int().min(0),
  scripts: z.array(DetectedScriptSchema).max(60),
});

/** A8 — is a trust topic answered explicitly on the store? */
export const TrustInsightBodySchema = z.object({
  kind: z.literal('trust'),
  topic: TrustTopicSchema,
  found: z.boolean(),
  /** What the store states (quoted), when found. */
  statement: z.string().max(600).optional(),
  /** What is missing or unclear, merchant-readable. */
  gaps: z.array(z.string().min(1).max(300)).max(6),
});

export const InsightBodySchema = z.discriminatedUnion('kind', [
  DesignInsightBodySchema,
  CopyInsightBodySchema,
  AppBloatInsightBodySchema,
  TrustInsightBodySchema,
]);
export type InsightBody = z.infer<typeof InsightBodySchema>;

/** Full insight as produced by the worker and stored in the `Insight` table. */
export const InsightSchema = z.object({
  kind: InsightKindSchema,
  severity: InsightSeveritySchema,
  title: z.string().min(1).max(160),
  body: InsightBodySchema,
  evidence: z.array(InsightEvidenceSchema).min(1).max(10),
  /** Related check id when the insight elaborates on a finding. */
  checkId: z.string().optional(),
});
export type Insight = z.infer<typeof InsightSchema>;
