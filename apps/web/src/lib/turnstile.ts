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
 * Cloudflare's test keys always pass and render a "for testing only" banner — they keep the
 * anonymous audit flow working but provide no bot protection. Production does not count them
 * as bot protection: anonymous audits stay available (a missing real widget never takes the
 * public audit offline) but share a global hourly limit (see weakBotProtection), and a warning
 * is logged once. Swap in real keys via TURNSTILE_SECRET_KEY / NEXT_PUBLIC_TURNSTILE_SITE_KEY.
 */
export function turnstileUsesTestKeys(): boolean {
  const { TURNSTILE_SECRET_KEY, NEXT_PUBLIC_TURNSTILE_SITE_KEY } = env();
  return (
    isTurnstileTestKey(TURNSTILE_SECRET_KEY) || isTurnstileTestKey(NEXT_PUBLIC_TURNSTILE_SITE_KEY)
  );
}

/** Production running on test keys: anonymous audits get the stricter global limit. */
export function weakBotProtection(): boolean {
  return isProduction() && turnstileUsesTestKeys();
}

/** Only a *missing* secret disables anonymous audits in production. */
export function turnstileConfigProblem(): string | null {
  if (!isProduction()) return null;
  if (!env().TURNSTILE_SECRET_KEY) return 'captcha_not_configured';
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
  if (problem) return { ok: false, reason: problem };
  if (isProduction() && turnstileUsesTestKeys() && !warnedAboutTestKeys) {
    warnedAboutTestKeys = true;
    console.warn(
      '[turnstile] production is running Cloudflare TEST keys: anonymous audits are not bot-protected and share a global hourly limit. Set real keys in TURNSTILE_SECRET_KEY / NEXT_PUBLIC_TURNSTILE_SITE_KEY.',
    );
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
