import Link from 'next/link';
import { formatMoney, snapshotInUsd } from '@storelens/shared';
import { TableScroller } from '@storelens/ui';
import { requireSuperAdmin } from '@/lib/admin';
import { formatPrice } from '@/lib/billing';
import { db } from '@/lib/db';
import { usdRatesFor } from '@/lib/fx';
import { snapshotOf } from '@/lib/shopify';

export const metadata = { title: 'Admin · Subscribers' };
export const dynamic = 'force-dynamic';

const STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'expired'] as const;
type Status = (typeof STATUSES)[number];

const TONE: Record<Status, string> = {
  active: 'bg-success/15 text-success',
  trialing: 'bg-primary/15 text-primary',
  past_due: 'bg-warning/15 text-warning-foreground dark:text-warning',
  canceled: 'bg-muted text-muted-foreground',
  expired: 'bg-muted text-muted-foreground',
};

const day = (d: Date | null) =>
  d ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

/** Owner view: everyone on a plan, how they pay, when it renews and what they have paid. */
export default async function AdminSubscribersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; plan?: string }>;
}) {
  await requireSuperAdmin();
  const { status, plan } = await searchParams;
  const statusFilter = STATUSES.includes(status as Status) ? (status as Status) : undefined;
  const prisma = db();
  const [subs, plans, counts] = await Promise.all([
    prisma.subscription.findMany({
      where: {
        ...(statusFilter
          ? { status: statusFilter }
          : { status: { in: ['active', 'trialing', 'past_due'] } }),
        ...(plan ? { planId: plan } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 300,
      include: {
        plan: {
          select: { name: true, priceMonthlyCents: true, priceYearlyCents: true, currency: true },
        },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            storeUrl: true,
            shopifyConnections: {
              where: { status: 'active' },
              select: { snapshot: true },
            },
          },
        },
      },
    }),
    prisma.plan.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }),
    prisma.subscription.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  // Connected-store revenue is shown in US dollars (ADR-017).
  const rates = await usdRatesFor(
    ...subs.flatMap((s) => s.user.shopifyConnections.map((c) => snapshotOf(c.snapshot)?.currency)),
  );
  const paid = await prisma.payment.groupBy({
    by: ['userId', 'currency'],
    where: { status: 'succeeded', userId: { in: subs.map((s) => s.userId) } },
    _sum: { amountCents: true },
  });
  const paidBy = new Map<string, string>();
  for (const p of paid) {
    if (!p.userId) continue;
    const prev = paidBy.get(p.userId);
    const v = formatPrice(p._sum.amountCents ?? 0, p.currency) ?? '';
    paidBy.set(p.userId, prev ? `${prev} + ${v}` : v);
  }
  const count = (s: Status) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const next = { status: statusFilter, plan, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/admin/subscribers?${s}` : '/admin/subscribers';
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={qs({ status: s })}
            className={`rounded-2xl border bg-card p-4 transition-colors hover:border-primary ${statusFilter === s ? 'border-primary' : 'border-border'}`}
          >
            <div className="text-xs capitalize text-muted-foreground">{s.replace('_', ' ')}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{count(s)}</div>
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <Link
          href={qs({ plan: undefined })}
          className={`rounded-full px-3 py-1.5 ${!plan ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
        >
          All plans
        </Link>
        {plans.map((p) => (
          <Link
            key={p.id}
            href={qs({ plan: p.id })}
            className={`rounded-full px-3 py-1.5 ${plan === p.id ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
          >
            {p.name}
          </Link>
        ))}
        {statusFilter ? (
          <Link
            href={qs({ status: undefined })}
            className="ml-2 text-xs text-muted-foreground hover:underline"
          >
            Clear status filter
          </Link>
        ) : (
          <span className="ml-2 text-xs text-muted-foreground">
            Showing active, trialing and past due
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <TableScroller label="Subscribers table" hintClassName="px-4 pb-3">
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Subscriber</th>
                <th className="px-4 py-2.5 font-medium">Plan</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Billing</th>
                <th className="px-4 py-2.5 font-medium">Since</th>
                <th className="px-4 py-2.5 font-medium">Renews / ends</th>
                <th className="px-4 py-2.5 text-right font-medium">Store revenue (30d)</th>
                <th className="px-4 py-2.5 text-right font-medium">Total paid</th>
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => {
                const name = [s.user.firstName, s.user.lastName].filter(Boolean).join(' ');
                const price =
                  s.interval === 'year' ? s.plan.priceYearlyCents : s.plan.priceMonthlyCents;
                return (
                  <tr key={s.id} className="border-b border-border/60 last:border-0">
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/admin/users/${s.user.id}`}
                        className="font-medium hover:underline"
                      >
                        {name || s.user.email}
                      </Link>
                      {name ? (
                        <div className="text-xs text-muted-foreground">{s.user.email}</div>
                      ) : null}
                      {s.user.storeUrl ? (
                        <div className="text-xs text-muted-foreground">
                          {s.user.storeUrl.replace(/^https?:\/\//, '')}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      {s.plan.name}
                      <div className="text-xs text-muted-foreground">
                        {s.interval === 'year' ? 'Yearly' : 'Monthly'}
                        {price != null ? ` · ${formatPrice(price, s.plan.currency)}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${TONE[s.status]}`}
                      >
                        {s.status.replace('_', ' ')}
                      </span>
                      {s.cancelAtPeriodEnd ? (
                        <div className="mt-1 text-xs text-muted-foreground">
                          Cancels at period end
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {s.stripeSubscriptionId ? 'Card (Stripe)' : 'Manual / trial'}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {day(s.currentPeriodStart)}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {s.status === 'trialing'
                        ? `Trial ends ${day(s.trialEndsAt)}`
                        : day(s.currentPeriodEnd)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {(() => {
                        const snaps = s.user.shopifyConnections
                          .map((c) => snapshotOf(c.snapshot))
                          .filter((x): x is NonNullable<typeof x> => x !== null);
                        if (!snaps.length)
                          return <span className="text-muted-foreground">not connected</span>;
                        return snaps
                          .map((x) => {
                            const { snap, convertedFrom } = snapshotInUsd(x, rates);
                            const text = formatMoney(snap.revenue, snap.currency, {
                              maximumFractionDigits: 0,
                            });
                            return convertedFrom ? `≈ ${text}` : text;
                          })
                          .join(' + ');
                      })()}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {paidBy.get(s.userId) ?? '—'}
                    </td>
                  </tr>
                );
              })}
              {subs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                    No subscribers match these filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </TableScroller>
      </div>
    </div>
  );
}
