import 'server-only';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { db } from './db';

/**
 * Outcome of the GitHub Actions worker dispatches (ADR-014), kept in PlatformSetting so the
 * admin overview and /api/health can show when the on-demand worker stopped being started.
 * Holds timestamps, a counter and an HTTP status or error class: never a response body, URL
 * or token.
 */
export const WORKER_DISPATCH_SETTING = 'status.worker_dispatch';

const WorkerDispatchStatusSchema = z.object({
  lastSuccessAt: z.string().nullable().catch(null),
  lastFailureAt: z.string().nullable().catch(null),
  lastErrorCode: z.string().max(64).nullable().catch(null),
  consecutiveFailures: z.number().int().nonnegative().catch(0),
});
export type WorkerDispatchStatus = z.infer<typeof WorkerDispatchStatusSchema>;

export type DispatchOutcome = { ok: true } | { ok: false; code: string };

const NEVER: WorkerDispatchStatus = {
  lastSuccessAt: null,
  lastFailureAt: null,
  lastErrorCode: null,
  consecutiveFailures: 0,
};

/** Error class or network error code (e.g. `TimeoutError`, `ECONNRESET`), never a message. */
export function dispatchErrorCode(error: unknown): string {
  if (!(error instanceof Error)) return 'UNKNOWN';
  const cause: unknown = error.cause;
  const code =
    (cause instanceof Error && 'code' in cause ? cause.code : undefined) ??
    ('code' in error ? error.code : undefined);
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,39}$/.test(code)) return code;
  return /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error';
}

/** The status after one more dispatch. Failures keep counting until a dispatch succeeds. */
export function nextDispatchStatus(
  previous: WorkerDispatchStatus | null,
  outcome: DispatchOutcome,
  now: Date,
): WorkerDispatchStatus {
  const base = previous ?? NEVER;
  if (outcome.ok) return { ...base, lastSuccessAt: now.toISOString(), consecutiveFailures: 0 };
  return {
    ...base,
    lastFailureAt: now.toISOString(),
    lastErrorCode: outcome.code,
    consecutiveFailures: base.consecutiveFailures + 1,
  };
}

/** The recorded status; null when no dispatch was recorded yet or the database is unavailable. */
export async function readDispatchStatus(): Promise<WorkerDispatchStatus | null> {
  try {
    const row = await db().platformSetting.findUnique({ where: { key: WORKER_DISPATCH_SETTING } });
    if (!row) return null;
    const parsed = WorkerDispatchStatusSchema.safeParse(row.value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Persist the outcome of one dispatch and report failures to Sentry. Never throws: it runs after
 * the response (see wakeWorker) and must not affect the request that enqueued the job. The
 * read-modify-write can lose a count when two dispatches finish at the same moment, which is
 * acceptable for a status display.
 */
export async function recordDispatchOutcome(
  outcome: DispatchOutcome,
  now = new Date(),
): Promise<void> {
  if (!outcome.ok) {
    Sentry.captureMessage('Worker dispatch failed', {
      level: 'error',
      tags: { area: 'worker-dispatch', code: outcome.code },
      fingerprint: ['worker-dispatch-failed', outcome.code],
    });
  }
  try {
    const value = nextDispatchStatus(await readDispatchStatus(), outcome, now);
    await db().platformSetting.upsert({
      where: { key: WORKER_DISPATCH_SETTING },
      create: { key: WORKER_DISPATCH_SETTING, value },
      update: { value },
    });
  } catch (error) {
    console.error('[queue] could not record worker dispatch status:', dispatchErrorCode(error));
  }
  if (!outcome.ok) await Sentry.flush(2_000);
}
