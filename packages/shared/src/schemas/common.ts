import { z } from 'zod';
import {
  AUDIT_ERROR_CODES,
  AUDIT_STATUSES,
  BUDGET_RANGES,
  CHECK_APPLIES_TO,
  CHECK_CATEGORIES,
  CHECK_METHODS,
  CHECK_TAGS,
  DEVICES,
  FINDING_STATUSES,
  LEAD_STATUSES,
  PAGE_TYPES,
  PDF_STATUSES,
  PLATFORMS,
  PROGRESS_STATES,
  STEP_STATUSES,
  USER_ROLES,
} from '../constants.js';

export const AuditStatusSchema = z.enum(AUDIT_STATUSES);
export const PageTypeSchema = z.enum(PAGE_TYPES);
export const DeviceSchema = z.enum(DEVICES);
export const FindingStatusSchema = z.enum(FINDING_STATUSES);
export const CheckMethodSchema = z.enum(CHECK_METHODS);
export const PlatformSchema = z.enum(PLATFORMS);
export const CheckAppliesToSchema = z.enum(CHECK_APPLIES_TO);
export const CheckCategorySchema = z.enum(CHECK_CATEGORIES);
export const CheckTagSchema = z.enum(CHECK_TAGS);
export const ProgressStateSchema = z.enum(PROGRESS_STATES);
export const LeadStatusSchema = z.enum(LEAD_STATUSES);
export const BudgetRangeSchema = z.enum(BUDGET_RANGES);
export const UserRoleSchema = z.enum(USER_ROLES);
export const PdfStatusSchema = z.enum(PDF_STATUSES);
export const AuditErrorCodeSchema = z.enum(AUDIT_ERROR_CODES);
export const StepStatusSchema = z.enum(STEP_STATUSES);

/** Impact and effort are 1–5 integers (PRD §4). */
export const ImpactSchema = z.number().int().min(1).max(5);
export const EffortSchema = z.number().int().min(1).max(5);
/** Confidence is 0–1. */
export const ConfidenceSchema = z.number().min(0).max(1);
/** Scores are 0–100. */
export const ScoreSchema = z.number().min(0).max(100);

export const BoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().min(0),
  h: z.number().min(0),
});
export type Box = z.infer<typeof BoxSchema>;

export const IsoDateStringSchema = z.iso.datetime({ offset: true });
