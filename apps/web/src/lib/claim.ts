import 'server-only';
import { cookies } from 'next/headers';
import { randomToken, safeEqual, sha256Hex } from '@storelens/shared/server';
import { isProduction } from './env';

const COOKIE_PREFIX = 'sl_claim_';
const MAX_AGE_SECONDS = 30 * 24 * 3600;

/**
 * Anonymous creators prove they started an audit with an httpOnly claim cookie; only the
 * browser that started the audit can later attach it to an account through the email gate
 * (plan §1, ambiguity 2). The database stores only the token's hash.
 */
export function newClaimToken(): { token: string; hash: string } {
  const token = randomToken(24);
  return { token, hash: sha256Hex(token) };
}

export async function setClaimCookie(auditId: string, token: string): Promise<void> {
  const jar = await cookies();
  jar.set(`${COOKIE_PREFIX}${auditId}`, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function readClaimToken(auditId: string): Promise<string | null> {
  const jar = await cookies();
  return jar.get(`${COOKIE_PREFIX}${auditId}`)?.value ?? null;
}

export async function hasValidClaim(
  auditId: string,
  claimTokenHash: string | null,
): Promise<boolean> {
  if (!claimTokenHash) return false;
  const token = await readClaimToken(auditId);
  if (!token) return false;
  return safeEqual(sha256Hex(token), claimTokenHash);
}

export async function clearClaimCookie(auditId: string): Promise<void> {
  const jar = await cookies();
  jar.delete(`${COOKIE_PREFIX}${auditId}`);
}
