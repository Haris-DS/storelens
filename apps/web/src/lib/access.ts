import 'server-only';
import { currentUser } from './auth';
import { hasValidClaim } from './claim';
import { db } from './db';

export type AccessDecision =
  | { allowed: true; role: 'owner' | 'admin' | 'creator' }
  | { allowed: false; status: 403 | 404; code: string; message: string };

/**
 * Row-level access (PRD §8): who may manage an audit — its owner, an admin, or the anonymous
 * browser holding a valid claim cookie. Everyone else gets 404 (no existence leak).
 */
export async function canManageAudit(auditId: string): Promise<AccessDecision> {
  const audit = await db().audit.findUnique({
    where: { id: auditId },
    select: { id: true, userId: true, claimTokenHash: true },
  });
  if (!audit)
    return { allowed: false, status: 404, code: 'NOT_FOUND', message: 'Audit not found.' };
  const user = await currentUser();
  if (user?.role === 'admin') return { allowed: true, role: 'admin' };
  if (user && audit.userId === user.id) return { allowed: true, role: 'owner' };
  if (!audit.userId && (await hasValidClaim(auditId, audit.claimTokenHash)))
    return { allowed: true, role: 'creator' };
  return { allowed: false, status: 404, code: 'NOT_FOUND', message: 'Audit not found.' };
}
