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

const MIN = 60_000;
const AUTH_LIMITS = {
  // Password guessing: per IP and per account.
  password: { ip: [20, 15 * MIN], email: [8, 15 * MIN] },
  signup: { ip: [5, 60 * MIN], email: [3, 60 * MIN] },
  reset: { ip: [5, 60 * MIN], email: [3, 60 * MIN] },
  'magic-link': { ip: [5, 60 * MIN], email: [3, 60 * MIN] },
} as const;

/**
 * Per-IP and per-email limits for auth endpoints (on top of Supabase's own). Returns a message
 * when the caller must wait, or null.
 */
export function authLimit(
  kind: keyof typeof AUTH_LIMITS,
  ipHash: string | null,
  email: string | null,
): string | null {
  const l = AUTH_LIMITS[kind];
  const ipOk = allowRequest(`auth:${kind}:ip:${ipHash ?? 'anon'}`, l.ip[0], l.ip[1]);
  const emailOk = email
    ? allowRequest(`auth:${kind}:email:${email.toLowerCase()}`, l.email[0], l.email[1])
    : true;
  return ipOk && emailOk ? null : 'Too many attempts. Please wait a few minutes and try again.';
}
