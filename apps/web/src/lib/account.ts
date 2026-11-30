import 'server-only';
import type { Entitlements } from '@storelens/shared';
import type { CurrentUser } from './auth';
import { entitlementsFor, usageSince } from './billing';
import { db } from './db';

export interface AccountOverview {
  ent: Entitlements;
  usage: { audits: number; stores: number };
  pendingRequest: { planName: string } | null;
}

/** Plan, usage and any pending plan change for the account pages and dashboard. */
export async function loadAccountOverview(user: CurrentUser): Promise<AccountOverview | null> {
  const ent = await entitlementsFor(user);
  if (!ent) return null;
  const [usage, pending] = await Promise.all([
    usageSince(user.id, ent.periodStart),
    db().planRequest.findFirst({
      where: { userId: user.id, status: 'pending' },
      orderBy: { createdAt: 'desc' },
      select: { plan: { select: { name: true } } },
    }),
  ]);
  return {
    ent,
    usage: { audits: usage.audits, stores: usage.storeIds.size },
    pendingRequest: pending ? { planName: pending.plan.name } : null,
  };
}
