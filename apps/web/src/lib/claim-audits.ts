import 'server-only';
import { cookies } from 'next/headers';
import { safeEqual, sha256Hex } from '@storelens/shared/server';
import { db } from './db';

const COOKIE_PREFIX = 'sl_claim_';

/**
 * After sign-in, attach every audit this browser created anonymously (claim cookies) to the
 * user: set the owner, record the claim (the owner then sees that report in full, decision D5),
 * drop the 30-day expiry, clear the claim hash, delete the cookies.
 *
 * Signing in never takes ownership of the audited *store*: anyone can audit any store, so
 * store-level rights need an explicit action (see canManageStore in access.ts).
 */
export async function claimAuditsForUser(userId: string): Promise<string[]> {
  const jar = await cookies();
  const claims = jar.getAll().filter((c) => c.name.startsWith(COOKIE_PREFIX));
  if (claims.length === 0) return [];
  const prisma = db();
  const claimed: string[] = [];

  for (const cookie of claims) {
    const auditId = cookie.name.slice(COOKIE_PREFIX.length);
    const audit = await prisma.audit.findUnique({
      where: { id: auditId },
      select: { id: true, userId: true, claimTokenHash: true },
    });
    if (
      audit &&
      !audit.userId &&
      audit.claimTokenHash &&
      safeEqual(sha256Hex(cookie.value), audit.claimTokenHash)
    ) {
      // Only an audit that is still unclaimed moves (a concurrent sign-in cannot take it twice).
      const updated = await prisma.audit.updateMany({
        where: { id: audit.id, userId: null, claimTokenHash: audit.claimTokenHash },
        data: { userId, claimedAt: new Date(), expiresAt: null, claimTokenHash: null },
      });
      if (updated.count === 1) claimed.push(audit.id);
    }
    try {
      jar.delete(cookie.name);
    } catch {
      // not in a mutable cookie context; the cookie is harmless once the hash is cleared
    }
  }
  return claimed;
}
