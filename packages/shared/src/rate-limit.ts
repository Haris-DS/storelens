/**
 * Audit rate-limit policy (Growth Suite Phase 0; extends ADR-005).
 *
 * Independent limits apply to `POST /api/audits`:
 * - per-IP burst: every request, signed in or not, regardless of cache hits — stops scripted
 *   floods even from accounts;
 * - active audits: audits one account (or anonymous IP) has waiting or running at once (admins
 *   exempt). Audits now wait in line while no worker runs instead of failing (ADR-016), so this
 *   keeps one requester from filling the queue during an outage;
 * - anonymous daily: audits created from one IP without an account (PRD §6: 3/day);
 * - account daily: audits created by one signed-in account (admins exempt);
 * - anonymous hourly, all networks together: only while bot protection is weak (production on
 *   Cloudflare's Turnstile test keys), so a script rotating IPs cannot run unlimited audits.
 *
 * Counting happens in Postgres (no Redis on the web hot path); this module only decides.
 */

export const AUDIT_RATE_LIMITS = {
  /** Audits created without an account per IP per 24 h. */
  anonymousPerDay: 3,
  /** Audits created by one signed-in account per 24 h. */
  accountPerDay: 25,
  /** Audit requests from one IP inside the burst window. */
  ipBurst: { max: 6, windowMs: 10 * 60 * 1000 },
  /** Audits one account, or one IP without an account, may have waiting or running at once. */
  activePerRequester: 3,
  /** Suggested wait after hitting the active-audit limit (an audit usually takes 1–3 minutes). */
  activeRetryAfterMs: 5 * 60 * 1000,
  /** Anonymous audits per hour from all networks while bot protection is weak. */
  anonymousPerHourWeakCaptcha: 20,
  hourMs: 60 * 60 * 1000,
  dayMs: 24 * 60 * 60 * 1000,
} as const;

export interface AuditRateLimitCounts {
  /** Audits created from this IP inside the burst window. */
  ipBurst: number;
  /**
   * Audits this account (or this IP without an account) has waiting or running. Undefined = not
   * counted (no limit).
   */
  active?: number;
  /** Audits created anonymously from this IP in the last 24 h (anonymous callers only). */
  anonymousDay?: number;
  /** Audits created by this account in the last 24 h (signed-in callers only). */
  accountDay?: number;
  /**
   * Anonymous audits created from all networks in the last hour. Counted only while bot
   * protection is weak; undefined = no global limit.
   */
  anonymousGlobalHour?: number;
}

export interface AuditRateLimitSubject {
  authenticated: boolean;
  admin: boolean;
}

export type AuditRateLimitDecision =
  | { ok: true }
  | {
      ok: false;
      code: 'RATE_LIMITED';
      limit: 'ip_burst' | 'active_audits' | 'anonymous_day' | 'anonymous_global' | 'account_day';
      message: string;
      retryAfterSeconds: number;
    };

/**
 * Decide whether an audit request may proceed. Order matters: the burst check runs first so a
 * flood is cut off with the shortest retry window; the active-audit limit and daily limits follow.
 */
export function auditRateLimitDecision(
  counts: AuditRateLimitCounts,
  subject: AuditRateLimitSubject,
  limits: typeof AUDIT_RATE_LIMITS = AUDIT_RATE_LIMITS,
): AuditRateLimitDecision {
  if (counts.ipBurst >= limits.ipBurst.max) {
    return {
      ok: false,
      code: 'RATE_LIMITED',
      limit: 'ip_burst',
      message:
        'Too many audits started from your network in a short time. Please wait a few minutes.',
      retryAfterSeconds: Math.ceil(limits.ipBurst.windowMs / 1000),
    };
  }
  if (!subject.admin && counts.active !== undefined && counts.active >= limits.activePerRequester) {
    return {
      ok: false,
      code: 'RATE_LIMITED',
      limit: 'active_audits',
      message: `You already have ${limits.activePerRequester} audits waiting or running. Please wait for one to finish before starting another.`,
      retryAfterSeconds: Math.ceil(limits.activeRetryAfterMs / 1000),
    };
  }
  if (!subject.authenticated) {
    if ((counts.anonymousDay ?? 0) >= limits.anonymousPerDay) {
      return {
        ok: false,
        code: 'RATE_LIMITED',
        limit: 'anonymous_day',
        message: `You can run ${limits.anonymousPerDay} free audits per day. Sign in to run more.`,
        retryAfterSeconds: Math.ceil(limits.dayMs / 1000),
      };
    }
    if (
      counts.anonymousGlobalHour !== undefined &&
      counts.anonymousGlobalHour >= limits.anonymousPerHourWeakCaptcha
    ) {
      return {
        ok: false,
        code: 'RATE_LIMITED',
        limit: 'anonymous_global',
        message:
          'Free audits are very busy right now. Please sign in to run an audit, or try again in an hour.',
        retryAfterSeconds: Math.ceil(limits.hourMs / 1000),
      };
    }
    return { ok: true };
  }
  if (!subject.admin && (counts.accountDay ?? 0) >= limits.accountPerDay) {
    return {
      ok: false,
      code: 'RATE_LIMITED',
      limit: 'account_day',
      message: `Your account has reached ${limits.accountPerDay} audits in 24 hours. Please try again tomorrow or contact us for a higher limit.`,
      retryAfterSeconds: Math.ceil(limits.dayMs / 1000),
    };
  }
  return { ok: true };
}

/**
 * Cloudflare's documented Turnstile test keys (always pass / always block / forces a challenge).
 * They provide no protection and render a "for testing only" banner; production must refuse them.
 * Site keys look like `1x00000000000000000000AA`, secrets like `1x0000000000000000000000000000000AA`.
 */
export function isTurnstileTestKey(key: string | undefined | null): boolean {
  if (!key) return false;
  return /^[123]x0{20,}[A-Z]{2}$/.test(key.trim());
}
