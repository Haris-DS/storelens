const DAY_MS = 86_400_000;

/** Start of a rolling window of `days` days ending now. */
export function daysAgo(days: number, now = new Date()): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** Whole days left until `date` (0 when already past). */
export function daysUntil(date: Date, now = new Date()): number {
  return Math.max(0, Math.ceil((date.getTime() - now.getTime()) / DAY_MS));
}
