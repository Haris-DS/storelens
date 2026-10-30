import 'server-only';
import { env, isProduction } from './env';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileResult {
  ok: boolean;
  reason?: string;
}

/**
 * Verify a Cloudflare Turnstile token (PRD §6 rate limiting). When no secret is configured
 * outside production, verification is bypassed so local development works without keys.
 */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
): Promise<TurnstileResult> {
  const secret = env().TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (isProduction()) return { ok: false, reason: 'captcha_not_configured' };
    return { ok: true };
  }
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
