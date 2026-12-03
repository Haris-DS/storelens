import 'server-only';
import {
  monthStart,
  monthlyRevenueCents,
  isStaff,
  isSuperAdmin,
  type UserStatus,
} from '@storelens/shared';
import { currentUser } from './auth';
import { db } from './db';

/** Route-handler guard: the current user if admin, else null (callers answer 404). */
export async function adminOrNull() {
  const user = await currentUser();
  return user && isStaff(user.role) && user.status === 'active' ? user : null;
}

/** Owner-only API guard: the current user if super admin, else null (callers answer 404). */
export async function superAdminOrNull() {
  const user = await currentUser();
  return user && isSuperAdmin(user.role) && user.status === 'active' ? user : null;
}

export interface BusinessStats {
  users: number;
  newUsers30d: number;
  suspended: number;
  /** Sign-ups waiting for approval. */
  pendingUsers: number;
  byPlan: Array<{ planId: string; planName: string; trialing: number; active: number }>;
  pendingRequests: number;
  mrrByCurrency: Array<{ currency: string; cents: number }>;
  auditsThisMonth: number;
}

/** Platform-wide account, subscription and revenue numbers (real data only). */
export async function loadBusinessStats(now = new Date()): Promise<BusinessStats> {
  const prisma = db();
  const [
    users,
    newUsers30d,
    suspended,
    pendingUsers,
    plans,
    subs,
    pendingRequests,
    auditsThisMonth,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({
      where: { createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
    }),
    prisma.user.count({ where: { status: 'suspended' } }),
    prisma.user.count({ where: { status: 'pending' } }),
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
    pendingUsers,
    byPlan,
    pendingRequests,
    mrrByCurrency: [...mrr.entries()].map(([currency, cents]) => ({ currency, cents })),
    auditsThisMonth,
  };
}

export interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  storeUrl: string | null;
  role: string;
  status: string;
  createdAt: Date;
  planId: string | null;
  planName: string | null;
  subStatus: string | null;
  trialEndsAt: Date | null;
  auditsThisMonth: number;
}

export async function listUsers(
  query: string | null,
  now = new Date(),
  status?: UserStatus,
): Promise<AdminUserRow[]> {
  const prisma = db();
  const users = await prisma.user.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(query
        ? {
            OR: [
              { email: { contains: query.toLowerCase() } },
              { firstName: { contains: query, mode: 'insensitive' } },
              { lastName: { contains: query, mode: 'insensitive' } },
              { storeUrl: { contains: query.toLowerCase() } },
              { phone: { contains: query } },
            ],
          }
        : {}),
    },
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
    name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name,
    phone: u.phone,
    storeUrl: u.storeUrl,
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

export interface PaymentStats {
  collectedThisMonth: Array<{ currency: string; cents: number }>;
  collected30d: Array<{ currency: string; cents: number }>;
  collectedAllTime: Array<{ currency: string; cents: number }>;
  failed30d: number;
  refunded30d: number;
  payingCustomers: number;
}

/** Money actually collected (Stripe-confirmed payments), per currency. */
export async function loadPaymentStats(now = new Date()): Promise<PaymentStats> {
  const prisma = db();
  const since30 = new Date(now.getTime() - 30 * 86_400_000);
  const sum = async (where: object) =>
    (
      await prisma.payment.groupBy({
        by: ['currency'],
        where: { status: 'succeeded', ...where },
        _sum: { amountCents: true },
      })
    ).map((r) => ({ currency: r.currency, cents: r._sum.amountCents ?? 0 }));
  const [m, d30, all, failed30d, refunded30d, paying] = await Promise.all([
    sum({ createdAt: { gte: monthStart(now) } }),
    sum({ createdAt: { gte: since30 } }),
    sum({}),
    prisma.payment.count({ where: { status: 'failed', createdAt: { gte: since30 } } }),
    prisma.payment.count({ where: { status: 'refunded', createdAt: { gte: since30 } } }),
    prisma.subscription.count({ where: { status: 'active', stripeSubscriptionId: { not: null } } }),
  ]);
  return {
    collectedThisMonth: m,
    collected30d: d30,
    collectedAllTime: all,
    failed30d,
    refunded30d,
    payingCustomers: paying,
  };
}
