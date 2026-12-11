/**
 * What an audit recorded about its own coverage: how many page views the capture step took or
 * skipped, and why it has no PageSpeed data. Read from the stored pipeline steps (`Audit.steps`)
 * and the stored PageSpeed result (`Audit.psi`), never estimated: when the audit did not record
 * something, the report says nothing about it.
 *
 * Pure. `buildReportData` applies it, so the signed-in report, the share link and the PDF all
 * show the same words.
 */
import { z } from 'zod';

/** Why an audit has no PageSpeed data. */
export type SpeedGap = 'not_configured' | 'unavailable' | 'not_collected';

export interface ReportCoverage {
  /** Page views the capture step recorded; null when the audit did not record them. */
  pageViews: { captured: number; skipped: number; text: string } | null;
  /** Why the PageSpeed checks have no data; null when the audit has PageSpeed data. */
  speed: { gap: SpeedGap; text: string } | null;
}

/** Lenient on purpose: an older or odd step list hides these notes, it never breaks a report. */
const StoredStepsSchema = z.array(
  z.object({ key: z.string(), status: z.string(), message: z.string().optional() }),
);

/** The worker's capture step message: "6 page views" or "6 page views, 1 skipped". */
const CAPTURE_MESSAGE = /^(\d+) page views?(?:, (\d+) skipped)?$/;

/** The worker's performance step messages when it collected no PageSpeed data. */
const SKIPPED_PERFORMANCE: Record<string, SpeedGap> = {
  'PageSpeed Insights not configured': 'not_configured',
  'PageSpeed Insights unavailable': 'unavailable',
};

/**
 * What every PageSpeed check stores when the audit had no PageSpeed data
 * (packages/checks/src/lib/psi-metric.ts, global.lcp_mobile.ts, global.cls.ts).
 */
export const PSI_MISSING_SUMMARY = 'PageSpeed Insights data was not available for this store.';

const CAUSE: Record<Exclude<SpeedGap, 'not_collected'>, string> = {
  not_configured: 'StoreLens had no PageSpeed configuration when this audit ran',
  unavailable: 'PageSpeed Insights returned no data when this audit ran',
};

const NOT_COLLECTED = 'PageSpeed data was not collected for this audit';

const pageViews = (n: number) => `${n} page ${n === 1 ? 'view' : 'views'}`;

/**
 * @param steps  `Audit.steps` as stored.
 * @param psi    `Audit.psi` as stored: `null` means the audit saved no PageSpeed data; `undefined`
 *               means the caller did not load the column (demo data), so nothing is claimed.
 * @param speedScored Whether the stored scores include a speed score (older audits may).
 */
export function readCoverage(input: {
  steps: unknown;
  psi: unknown;
  speedScored: boolean;
}): ReportCoverage {
  const steps = StoredStepsSchema.safeParse(input.steps).data ?? [];
  return {
    pageViews: readPageViews(steps.find((s) => s.key === 'capture')),
    speed: readSpeed(
      steps.find((s) => s.key === 'performance'),
      input.psi,
      input.speedScored,
    ),
  };
}

type StoredStep = z.infer<typeof StoredStepsSchema>[number];

function readPageViews(step: StoredStep | undefined): ReportCoverage['pageViews'] {
  if (step?.status !== 'done') return null;
  const match = CAPTURE_MESSAGE.exec(step.message?.trim() ?? '');
  if (!match) return null;
  const captured = Number(match[1]);
  const skipped = Number(match[2] ?? 0);
  return {
    captured,
    skipped,
    text: skipped
      ? `${pageViews(captured)} captured · ${pageViews(skipped)} skipped`
      : `${pageViews(captured)} captured`,
  };
}

function readSpeed(
  step: StoredStep | undefined,
  psi: unknown,
  scored: boolean,
): ReportCoverage['speed'] {
  let gap: SpeedGap | null = null;
  if (step?.status === 'skipped') gap = SKIPPED_PERFORMANCE[step.message ?? ''] ?? 'not_collected';
  else if (psi === null) gap = 'not_collected';
  if (!gap) return null;
  if (gap === 'not_collected') return { gap, text: `${NOT_COLLECTED}.` };
  return {
    gap,
    text: scored
      ? `The PageSpeed checks could not be verified because ${CAUSE[gap]}.`
      : `Speed was not scored because ${CAUSE[gap]}.`,
  };
}

/** The reason a PageSpeed check shows when the audit had no PageSpeed data. */
export function speedCheckReason(gap: SpeedGap): string {
  return `${gap === 'not_collected' ? NOT_COLLECTED : CAUSE[gap]}, so this check could not be verified.`;
}

/**
 * Give the PageSpeed checks the same reason as the coverage summary. Only findings that stored the
 * generic "no PageSpeed data" text change, and only their wording: status, scores and evidence
 * stay exactly as the audit stored them.
 */
export function explainSpeedChecks<T extends { status: string; summary: string | null }>(
  findings: T[],
  speed: ReportCoverage['speed'],
): T[] {
  if (!speed) return findings;
  const reason = speedCheckReason(speed.gap);
  return findings.map((f) =>
    f.status === 'not_detectable' && f.summary === PSI_MISSING_SUMMARY
      ? { ...f, summary: reason }
      : f,
  );
}
