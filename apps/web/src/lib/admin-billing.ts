import 'server-only';
import { monthStart, monthlyRevenueCents } from '@storelens/shared';
import { currentUser } from './auth';
import { db } from './db';

/** Route-handler guard: the current user if admin, else null (callers answer 404). */
export async function adminOrNull() {
  const user = await currentUser();
  return user?.role === 'admin' ? user : null;
}

export interface BusinessStats {
  users: number;
  newUsers30d: number;
  suspended: number;
  byPlan: Array<{ planId: string; planName: string; trialing: number; active: number }>;
  pendingRequests: number;
  mrrByCurrency: Array<{ currency: string; cents: number }>;
  auditsThisMonth: number;
}

/** Platform-wide account, subscription and revenue numbers (real data only). */
export async function loadBusinessStats(now = new Date()): Promise<BusinessStats> {
  const prisma = db();
  const [users, newUsers30d, suspended, plans, subs, pendingRequests, auditsThisMonth] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({
        where: { createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
      }),
      prisma.user.count({ where: { status: 'suspended' } }),
      prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.subscription.findMany({
        select: { planId: true, status: true, interval: true, trialEndsAt: true },
      }),
      prisma.planRequest.count({ where: { status: 'pending' } }),
      prisma.audit.count({ where: { createdAt: { gte: monthStart(now) } } }),
    ]);
  const mrr = new Map<string, number>();
  const byPlan = plans.map((p) => {
    const mine = subs.filter((s) => s.planId === p.id);
    for (const s of mine) {
      const cents = monthlyRevenueCents(s, p);
      if (cents > 0) mrr.set(p.currency, (mrr.get(p.currency) ?? 0) + cents);
    }
    return {
      planId: p.id,
      planName: p.name,
      trialing: mine.filter((s) => s.status === 'trialing' && s.trialEndsAt && s.trialEndsAt > now)
        .length,
      active: mine.filter((s) => s.status === 'active').length,
    };
  });
  return {
    users,
    newUsers30d,
    suspended,
    byPlan,
    pendingRequests,
    mrrByCurrency: [...mrr.entries()].map(([currency, cents]) => ({ currency, cents })),
    auditsThisMonth,
  };
}

export interface AdminUserRow {
  id: string;
  email: string;
  role: string;
  status: string;
  createdAt: Date;
  planId: string | null;
  planName: string | null;
  subStatus: string | null;
  trialEndsAt: Date | null;
  auditsThisMonth: number;
}

export async function listUsers(query: string | null, now = new Date()): Promise<AdminUserRow[]> {
  const prisma = db();
  const users = await prisma.user.findMany({
    where: query ? { email: { contains: query.toLowerCase() } } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { subscription: { include: { plan: { select: { name: true } } } } },
  });
  const counts = await prisma.audit.groupBy({
    by: ['userId'],
    where: { userId: { in: users.map((u) => u.id) }, createdAt: { gte: monthStart(now) } },
    _count: { _all: true },
  });
  const byUser = new Map(counts.map((c) => [c.userId, c._count._all]));
  return users.map((u) => ({
    id: u.id,
    email: u.email,
    role: u.role,
    status: u.status,
    createdAt: u.createdAt,
    planId: u.subscription?.planId ?? null,
    planName: u.subscription?.plan.name ?? null,
    subStatus: u.subscription?.status ?? null,
    trialEndsAt: u.subscription?.trialEndsAt ?? null,
    auditsThisMonth: byUser.get(u.id) ?? 0,
  }));
}

/** End of a billing period starting `from` (one month or one year later). */
export function periodEnd(from: Date, interval: 'month' | 'year'): Date {
  const d = new Date(from);
  if (interval === 'year') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}
