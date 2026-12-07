import { z } from 'zod';

/**
 * Daily retention clean-up (privacy page): anonymous audits are deleted 30 days after they were
 * run, sign-in activity after 180 days. The worker records every run under this PlatformSetting
 * key so the admin console can show when it last ran and what it found.
 */
export const RETENTION_STATUS_KEY = 'maintenance.retention';

/** Sign-up / sign-in activity (AuthEvent) is kept this long. */
export const AUTH_EVENT_RETENTION_DAYS = 180;

/**
 * `report`: count what is due for deletion and delete nothing (the safe default).
 * `delete`: delete it. Switched on only with the owner's approval: there are no backups yet.
 */
export const RetentionModeSchema = z.enum(['report', 'delete']);
export type RetentionMode = z.infer<typeof RetentionModeSchema>;

const count = z.number().int().nonnegative();

export const RetentionCountsSchema = z.object({
  /** Anonymous audits past their expiry date (before this run deleted any). */
  expiredAudits: count,
  /** Of those, audits a lead was captured on. The lead is kept; only its audit link is cleared. */
  expiredWithLeads: count,
  /** Stores with no organization and no remaining audits and no merchant data. */
  orphanStores: count,
  /** Sign-up / sign-in activity older than AUTH_EVENT_RETENTION_DAYS. */
  oldAuthEvents: count,
  /** Delete mode only: audits actually deleted (a run stops after a time budget). */
  deletedAudits: count.default(0),
});
export type RetentionCounts = z.infer<typeof RetentionCountsSchema>;

export const RetentionStatusSchema = z.object({
  mode: RetentionModeSchema,
  /** ISO time the last run finished (successfully or not). */
  lastRunAt: z.string(),
  ok: z.boolean(),
  /** Error class and short message of a failed run; never data. */
  error: z.string().max(300).optional(),
  /** ISO time of the last successful run (kept when a later run fails). */
  lastSuccessAt: z.string().optional(),
  /** Counts from the last successful run. */
  counts: RetentionCountsSchema.optional(),
});
export type RetentionStatus = z.infer<typeof RetentionStatusSchema>;

/** The worker starts a run when the last successful one is older than this. */
export const RETENTION_DUE_AFTER_MS = 20 * 3_600_000;
/** The admin console warns when no run has succeeded for this long. */
export const RETENTION_OVERDUE_AFTER_MS = 48 * 3_600_000;

export function parseRetentionStatus(value: unknown): RetentionStatus | null {
  const parsed = RetentionStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function msSinceLastSuccess(status: RetentionStatus | null, now: Date): number {
  const last = status?.lastSuccessAt ? Date.parse(status.lastSuccessAt) : Number.NaN;
  return Number.isFinite(last) ? now.getTime() - last : Number.POSITIVE_INFINITY;
}

/** True when a run should start now (never ran, or last success too long ago). */
export function isRetentionDue(status: RetentionStatus | null, now: Date): boolean {
  return msSinceLastSuccess(status, now) >= RETENTION_DUE_AFTER_MS;
}

/** True when the clean-up has not succeeded for RETENTION_OVERDUE_AFTER_MS (or ever). */
export function isRetentionOverdue(status: RetentionStatus | null, now: Date): boolean {
  return msSinceLastSuccess(status, now) >= RETENTION_OVERDUE_AFTER_MS;
}
