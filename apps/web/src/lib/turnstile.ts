import 'server-only';
import { isTurnstileTestKey } from '@storelens/shared';
import { env, isProduction } from './env';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileResult {
  ok: boolean;
  reason?: string;
}

let warnedAboutTestKeys = false;

/**
 * Is the captcha actually protecting production? Cloudflare's test keys always pass (or always
 * fail) and show a "for testing only" banner — they are a development convenience, not
 * protection. Production treats them like a missing key.
 */
export function turnstileConfigProblem(): string | null {
  const { TURNSTILE_SECRET_KEY, NEXT_PUBLIC_TURNSTILE_SITE_KEY } = env();
  if (!isProduction()) return null;
  if (!TURNSTILE_SECRET_KEY) return 'captcha_not_configured';
  if (
    isTurnstileTestKey(TURNSTILE_SECRET_KEY) ||
    isTurnstileTestKey(NEXT_PUBLIC_TURNSTILE_SITE_KEY)
  )
    return 'captcha_test_keys_in_production';
  return null;
}

/**
 * Verify a Cloudflare Turnstile token (PRD §6 rate limiting). Called by `POST /api/audits`
 * before anything is enqueued or crawled. Outside production a missing secret bypasses
 * verification so local development works without keys; production never bypasses.
 */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
): Promise<TurnstileResult> {
  const problem = turnstileConfigProblem();
  if (problem) {
    if (!warnedAboutTestKeys) {
      warnedAboutTestKeys = true;
      console.error(
        `[turnstile] refusing anonymous audits: ${problem}. Set production keys in TURNSTILE_SECRET_KEY / NEXT_PUBLIC_TURNSTILE_SITE_KEY.`,
      );
    }
    return { ok: false, reason: problem };
  }
  const secret = env().TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: true }; // development/test only (see turnstileConfigProblem)

  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set('remoteip', remoteIp);
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(8_000),
    });
    const data = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    return data.success
      ? { ok: true }
      : { ok: false, reason: data['error-codes']?.join(',') ?? 'captcha_failed' };
  } catch {
    return { ok: false, reason: 'captcha_unavailable' };
  }
}
