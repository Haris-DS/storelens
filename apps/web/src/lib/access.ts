import 'server-only';
import { isStaff } from '@storelens/shared';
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
  if (isStaff(user?.role)) return { allowed: true, role: 'admin' };
  if (user && audit.userId === user.id) return { allowed: true, role: 'owner' };
  if (!audit.userId && (await hasValidClaim(auditId, audit.claimTokenHash)))
    return { allowed: true, role: 'creator' };
  return { allowed: false, status: 404, code: 'NOT_FOUND', message: 'Audit not found.' };
}

export type StoreAccessDecision =
  | { allowed: true; role: 'owner' | 'admin'; userId: string }
  | { allowed: false; status: 401 | 404; code: string; message: string };

const STORE_NOT_FOUND = {
  allowed: false,
  status: 404,
  code: 'NOT_FOUND',
  message: 'Store not found.',
} as const;

/**
 * Store ownership (business data such as traffic/sales metrics). Stores are shared by domain —
 * anyone can audit any store — so owning an *audit* never implies owning the *store*.
 * A store belongs to one organization (`Store.orgId`). An unowned store can be claimed by a
 * signed-in user who audited it, unless someone else already entered its metrics (rows from
 * before ownership existed belong to whoever entered them).
 *
 * Claims happen only on an explicit store-level write (saving metrics), never on reads or at
 * sign-in. Known limit: the first such claimant wins; there is no proof of store ownership yet
 * (Shopify OAuth / domain verification arrive with store verification in Phase 1b).
 */
export interface StoreOwnershipFacts {
  storeExists: boolean;
  storeOrgId: string | null;
  metricsUpdatedBy: string | null;
  userOrgId: string | null;
  userAuditedStore: boolean;
}

async function storeOwnershipFacts(storeId: string, userId: string): Promise<StoreOwnershipFacts> {
  const prisma = db();
  const [store, org, audited] = await Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: { orgId: true, metrics: { select: { updatedByUserId: true } } },
    }),
    prisma.organization.findFirst({ where: { ownerId: userId }, select: { id: true } }),
    prisma.audit.findFirst({ where: { storeId, userId }, select: { id: true } }),
  ]);
  return {
    storeExists: Boolean(store),
    storeOrgId: store?.orgId ?? null,
    metricsUpdatedBy: store?.metrics?.updatedByUserId ?? null,
    userOrgId: org?.id ?? null,
    userAuditedStore: Boolean(audited),
  };
}

/** Pure ownership rule (unit-tested). `claimable` = unowned and this user may take it. */
export function decideStoreOwnership(
  f: StoreOwnershipFacts,
  userId: string,
): 'owner' | 'claimable' | 'denied' {
  if (!f.storeExists || !f.userOrgId) return 'denied';
  if (f.storeOrgId) return f.storeOrgId === f.userOrgId ? 'owner' : 'denied';
  if (!f.userAuditedStore) return 'denied';
  if (f.metricsUpdatedBy && f.metricsUpdatedBy !== userId) return 'denied';
  return 'claimable';
}

/**
 * Read-only: may the current user see this store's business data? Used by the report. An
 * unowned store whose metrics (if any) this user entered counts as theirs.
 */
export async function isStoreOwner(storeId: string): Promise<boolean> {
  const user = await currentUser();
  if (!user) return false;
  if (isStaff(user.role)) return true;
  const decision = decideStoreOwnership(await storeOwnershipFacts(storeId, user.id), user.id);
  return decision !== 'denied';
}

/**
 * Read-only store access (dashboards): the owning organization, a user who could claim it (it
 * counts as theirs for reading, as in isStoreOwner), or an admin. Never claims the store.
 */
export async function canViewStore(storeId: string): Promise<StoreAccessDecision> {
  const user = await currentUser();
  if (!user)
    return { allowed: false, status: 401, code: 'SIGN_IN_REQUIRED', message: 'Sign in first.' };
  if (isStaff(user.role)) return { allowed: true, role: 'admin', userId: user.id };
  const decision = decideStoreOwnership(await storeOwnershipFacts(storeId, user.id), user.id);
  return decision === 'denied'
    ? STORE_NOT_FOUND
    : { allowed: true, role: 'owner', userId: user.id };
}

/**
 * Who may edit store-level settings (metrics, schedules): the owning organization, or an
 * admin. Call it only for explicit store-level writes: a claimable store is claimed for the
 * user's organization here, atomically (the first concurrent writer wins; the loser is
 * re-checked and denied). Accounts that are not active cannot manage or claim stores.
 */
export async function canManageStore(storeId: string): Promise<StoreAccessDecision> {
  const user = await currentUser();
  if (!user)
    return { allowed: false, status: 401, code: 'SIGN_IN_REQUIRED', message: 'Sign in first.' };
  if (isStaff(user.role)) return { allowed: true, role: 'admin', userId: user.id };
  if (user.status !== 'active') return STORE_NOT_FOUND;
  const facts = await storeOwnershipFacts(storeId, user.id);
  const decision = decideStoreOwnership(facts, user.id);
  if (decision === 'owner') return { allowed: true, role: 'owner', userId: user.id };
  if (decision === 'denied' || !facts.userOrgId) return STORE_NOT_FOUND;
  const claimed = await db().store.updateMany({
    where: { id: storeId, orgId: null },
    data: { orgId: facts.userOrgId },
  });
  if (claimed.count === 1) return { allowed: true, role: 'owner', userId: user.id };
  const after = await db().store.findUnique({ where: { id: storeId }, select: { orgId: true } });
  return after?.orgId === facts.userOrgId
    ? { allowed: true, role: 'owner', userId: user.id }
    : STORE_NOT_FOUND;
}
