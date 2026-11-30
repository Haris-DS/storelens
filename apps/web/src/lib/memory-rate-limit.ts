import 'server-only';

/**
 * Best-effort sliding-window limiter kept in memory (each serverless instance has its own
 * window). Good enough to stop casual abuse of free tools and AI chat; not a hard quota.
 */
const buckets = new Map<string, number[]>();

export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    buckets.set(key, list);
    return false;
  }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 10_000) buckets.clear();
  return true;
}
