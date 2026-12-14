import { z } from 'zod';
import { RevenueEstimateSchema } from './metrics';
import { CHECK_CATEGORIES, PIPELINE_STEPS } from '../constants';
import {
  AuditErrorCodeSchema,
  AuditStatusSchema,
  CheckCategorySchema,
  ConfidenceSchema,
  DeviceSchema,
  EffortSchema,
  FindingStatusSchema,
  ImpactSchema,
  PageTypeSchema,
  PdfStatusSchema,
  PlatformSchema,
  ProgressStateSchema,
  ScoreSchema,
  StepStatusSchema,
} from './common';
import { CheckIdSchema, EvidenceSchema, FixGuideSchema, UpliftRangeSchema } from './check';

const stepKeys = PIPELINE_STEPS.map((s) => s.key) as [
  (typeof PIPELINE_STEPS)[number]['key'],
  ...(typeof PIPELINE_STEPS)[number]['key'][],
];
export const PipelineStepKeySchema = z.enum(stepKeys);

/** One entry of `Audit.steps` (json). */
export const AuditStepSchema = z.object({
  key: PipelineStepKeySchema,
  label: z.string().max(120),
  status: StepStatusSchema,
  startedAt: z.iso.datetime({ offset: true }).optional(),
  finishedAt: z.iso.datetime({ offset: true }).optional(),
  /** Short merchant-facing detail, e.g. "Found 4 pages". */
  message: z.string().max(300).optional(),
});
export type AuditStep = z.infer<typeof AuditStepSchema>;
export const AuditStepsSchema = z.array(AuditStepSchema);

export const CategoryScoreSchema = z.object({
  /** null when no check in the category was detectable. */
  score: ScoreSchema.nullable(),
  passed: z.number().int().min(0),
  failed: z.number().int().min(0),
  warning: z.number().int().min(0),
  notDetectable: z.number().int().min(0),
  total: z.number().int().min(0),
});
export type CategoryScore = z.infer<typeof CategoryScoreSchema>;

export const CategoryScoresSchema = z.object(
  Object.fromEntries(CHECK_CATEGORIES.map((c) => [c, CategoryScoreSchema])) as Record<
    (typeof CHECK_CATEGORIES)[number],
    typeof CategoryScoreSchema
  >,
);
export type CategoryScores = z.infer<typeof CategoryScoresSchema>;

/** A finding as returned by the API / rendered in the report. */
export const FindingViewSchema = z.object({
  id: z.string(),
  checkId: CheckIdSchema,
  category: CheckCategorySchema,
  pageType: PageTypeSchema,
  device: DeviceSchema.nullable(),
  status: FindingStatusSchema,
  impact: ImpactSchema,
  effort: EffortSchema,
  confidence: ConfidenceSchema,
  priorityScore: z.number().min(0),
  title: z.string(),
  summary: z.string().nullable(),
  whyItMatters: z.string(),
  personalizedTitle: z.string().nullable(),
  personalizedWhy: z.string().nullable(),
  evidence: z.array(EvidenceSchema),
  /** Fully rendered fix guide (templates already substituted). */
  fixGuide: FixGuideSchema,
  isAov: z.boolean(),
  progress: ProgressStateSchema.nullable(),
  /** Phase 2 (B1): present only when store metrics and a sourced uplift range exist. */
  revenue: RevenueEstimateSchema.nullable().optional(),
  /**
   * Published benchmark range for this kind of fix (relative lift + source), shown to every
   * viewer as a labelled estimate — never a promise. Null when no sourced range exists.
   */
  uplift: UpliftRangeSchema.nullable().optional(),
});
export type FindingView = z.infer<typeof FindingViewSchema>;

/** Audit status payload polled by the progress screen. */
export const AuditStatusViewSchema = z.object({
  id: z.string(),
  status: AuditStatusSchema,
  progress: z.number().int().min(0).max(100),
  steps: AuditStepsSchema,
  errorCode: AuditErrorCodeSchema.nullable(),
  errorMessage: z.string().nullable(),
  isLimited: z.boolean(),
  /** The exact page the merchant entered (null for a homepage audit). */
  entryUrl: z.string().nullable().optional(),
  store: z.object({
    url: z.url(),
    domain: z.string(),
    platform: PlatformSchema,
    themeName: z.string().nullable(),
  }),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
  pdfStatus: PdfStatusSchema.nullable(),
  /**
   * Still in line longer than usual, or its worker stopped mid-run and a worker will restart it
   * (ADR-016). The audit keeps its place; it is not failed.
   */
  delayed: z.boolean().optional(),
});
export type AuditStatusView = z.infer<typeof AuditStatusViewSchema>;
