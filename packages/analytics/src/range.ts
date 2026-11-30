import type { DateRange, RangePreset } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const RANGE_PRESETS: Record<RangePreset, { days: number; label: string }> = {
  '7d': { days: 7, label: 'Last 7 days' },
  '28d': { days: 28, label: 'Last 28 days' },
  '90d': { days: 90, label: 'Last 90 days' },
};

/** Longest range a dashboard will query (keeps API quotas and demo generation bounded). */
export const MAX_RANGE_DAYS = 366;

/** Parse an ISO date as a UTC calendar day (no time-zone drift). Rejects impossible dates. */
export function parseIsoDate(value: string): Date | null {
  if (!ISO_DATE.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || toIsoDate(d) !== value ? null : d;
}

export function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  if (!d) throw new Error(`Invalid ISO date: ${iso}`);
  return toIsoDate(new Date(d.getTime() + days * DAY_MS));
}

/** Number of days in an inclusive range (0 for invalid input). */
export function rangeLength(range: DateRange): number {
  const s = parseIsoDate(range.start);
  const e = parseIsoDate(range.end);
  if (!s || !e) return 0;
  return Math.round((e.getTime() - s.getTime()) / DAY_MS) + 1;
}

/** Every ISO date in the range, oldest first. */
export function eachDay(range: DateRange): string[] {
  const n = rangeLength(range);
  return Array.from({ length: Math.max(0, n) }, (_, i) => addDays(range.start, i));
}

/**
 * A preset ending *yesterday* (today is incomplete in every analytics source, and partial days
 * make period-over-period deltas look like a drop).
 */
export function presetRange(preset: RangePreset, today: Date = new Date()): DateRange {
  const end = addDays(toIsoDate(today), -1);
  return { start: addDays(end, -(RANGE_PRESETS[preset].days - 1)), end };
}

/** The same-length period immediately before `range`. */
export function previousRange(range: DateRange): DateRange {
  const n = rangeLength(range);
  const end = addDays(range.start, -1);
  return { start: addDays(end, -(n - 1)), end };
}

export interface ParsedRangeQuery {
  range: DateRange;
  preset: RangePreset | 'custom';
  compare: boolean;
}

/**
 * Parse dashboard query params (`range=7d|28d|90d` or `start`+`end`, `compare=0|1`).
 * Invalid input falls back to the 28-day preset instead of erroring: these come from URLs
 * people share and edit by hand. Custom ranges are clamped to MAX_RANGE_DAYS and to yesterday.
 */
export function parseRangeQuery(
  params: Record<string, string | string[] | undefined>,
  today: Date = new Date(),
): ParsedRangeQuery {
  const one = (k: string): string | undefined => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const compare = one('compare') !== '0';
  const yesterday = addDays(toIsoDate(today), -1);

  const start = one('start');
  const end = one('end');
  if (start && end && parseIsoDate(start) && parseIsoDate(end)) {
    // Order first, then clamp: a reversed range must not dodge the "no future days" rule.
    let [s, e] = start <= end ? [start, end] : [end, start];
    if (e > yesterday) e = yesterday;
    if (s > e) s = e;
    if (rangeLength({ start: s, end: e }) > MAX_RANGE_DAYS) s = addDays(e, -(MAX_RANGE_DAYS - 1));
    return { range: { start: s, end: e }, preset: 'custom', compare };
  }

  const preset = one('range');
  const p: RangePreset = preset === '7d' || preset === '90d' ? preset : '28d';
  return { range: presetRange(p, today), preset: p, compare };
}
