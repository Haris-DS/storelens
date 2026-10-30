import { z } from 'zod';
import { FindingStatusSchema, IsoDateStringSchema, ScheduleCadenceSchema } from './common';

/** Scheduled re-audits (B5): one schedule per store, owned by the user who enabled it. */
export const ScheduleInputSchema = z.object({
  cadence: ScheduleCadenceSchema,
  /** Email a regression alert when a previously passing check fails. */
  alertOnRegression: z.boolean().default(true),
  /** Send the digest after each scheduled audit (requires an email provider). */
  digest: z.boolean().default(true),
});
export type ScheduleInput = z.infer<typeof ScheduleInputSchema>;

export const ScheduleSchema = ScheduleInputSchema.extend({
  storeId: z.string(),
  nextRunAt: IsoDateStringSchema,
  lastAuditId: z.string().nullable(),
  enabled: z.boolean(),
});
export type Schedule = z.infer<typeof ScheduleSchema>;

/** One line of the "what changed" comparison between two audits of the same store. */
export const FindingChangeSchema = z.object({
  checkId: z.string(),
  title: z.string(),
  before: FindingStatusSchema.nullable(),
  after: FindingStatusSchema.nullable(),
  change: z.enum(['new_issue', 'fixed', 'regressed', 'improved', 'unchanged', 'no_longer_checked']),
});
export type FindingChange = z.infer<typeof FindingChangeSchema>;

export const AuditDiffSchema = z.object({
  previousAuditId: z.string(),
  currentAuditId: z.string(),
  scoreBefore: z.number().nullable(),
  scoreAfter: z.number().nullable(),
  changes: z.array(FindingChangeSchema),
  counts: z.object({
    newIssues: z.number().int().min(0),
    fixed: z.number().int().min(0),
    regressed: z.number().int().min(0),
    improved: z.number().int().min(0),
    unchanged: z.number().int().min(0),
  }),
});
export type AuditDiff = z.infer<typeof AuditDiffSchema>;
