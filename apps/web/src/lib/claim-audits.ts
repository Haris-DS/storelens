import 'server-only';
import { cookies } from 'next/headers';
import { safeEqual, sha256Hex } from '@storelens/shared/server';
import { db } from './db';

const COOKIE_PREFIX = 'sl_claim_';

/**
 * After sign-in, attach every audit this browser created anonymously (claim cookies) to the
 * user: set the owner, drop the 30-day expiry, clear the claim hash, delete the cookies.
 * Also attaches the audit's store to the user's personal organization.
 */
export async function claimAuditsForUser(userId: string): Promise<string[]> {
  const jar = await cookies();
  const claims = jar.getAll().filter((c) => c.name.startsWith(COOKIE_PREFIX));
  if (claims.length === 0) return [];
  const prisma = db();
  const org = await prisma.organization.findFirst({
    where: { ownerId: userId },
    select: { id: true },
  });
  const claimed: string[] = [];

  for (const cookie of claims) {
    const auditId = cookie.name.slice(COOKIE_PREFIX.length);
    const audit = await prisma.audit.findUnique({
      where: { id: auditId },
      select: { id: true, userId: true, claimTokenHash: true, storeId: true },
    });
    if (
      audit &&
      !audit.userId &&
      audit.claimTokenHash &&
      safeEqual(sha256Hex(cookie.value), audit.claimTokenHash)
    ) {
      await prisma.$transaction([
        prisma.audit.update({
          where: { id: audit.id },
          data: { userId, expiresAt: null, claimTokenHash: null },
        }),
        ...(org
          ? [
              // Same rule as decideStoreOwnership: never take over a store whose metrics
              // another user entered.
              prisma.store.updateMany({
                where: {
                  id: audit.storeId,
                  orgId: null,
                  OR: [
                    { metrics: { is: null } },
                    { metrics: { is: { updatedByUserId: null } } },
                    { metrics: { is: { updatedByUserId: userId } } },
                  ],
                },
                data: { orgId: org.id },
              }),
            ]
          : []),
      ]);
      claimed.push(audit.id);
    }
    try {
      jar.delete(cookie.name);
    } catch {
      // not in a mutable cookie context; the cookie is harmless once the hash is cleared
    }
  }
  return claimed;
}
