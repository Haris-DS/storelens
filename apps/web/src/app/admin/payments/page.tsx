import Link from 'next/link';
import { TableScroller } from '@storelens/ui';
import { RefundButton } from '@/components/admin/forms';
import { requireSuperAdmin } from '@/lib/admin';
import { loadPaymentStats } from '@/lib/admin-billing';
import { formatPrice } from '@/lib/billing';
import { db } from '@/lib/db';
import { stripeMode } from '@/lib/stripe';

export const metadata = { title: 'Admin · Payments' };
export const dynamic = 'force-dynamic';

const money = (rows: Array<{ currency: string; cents: number }>) =>
  rows.length ? rows.map((r) => formatPrice(r.cents, r.currency)).join(' + ') : '—';

const TONE: Record<string, string> = {
  succeeded: 'bg-success/15 text-success',
  failed: 'bg-destructive/15 text-destructive',
  refunded: 'bg-muted text-muted-foreground',
  pending: 'bg-muted text-muted-foreground',
};

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireSuperAdmin();
  const { status } = await searchParams;
  const filter =
    status === 'succeeded' || status === 'failed' || status === 'refunded' ? status : undefined;
  const [stats, payments] = await Promise.all([
    loadPaymentStats(),
    db().payment.findMany({
      where: filter ? { status: filter } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { user: { select: { id: true, email: true } } },
    }),
  ]);
  const plans = new Map(
    (await db().plan.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name]),
  );
  const mode = stripeMode();
  const dash =
    mode === 'test' ? 'https://dashboard.stripe.com/test' : 'https://dashboard.stripe.com';

  const cards = [
    ['Collected this month', money(stats.collectedThisMonth)],
    ['Collected (30 days)', money(stats.collected30d)],
    ['Collected (all time)', money(stats.collectedAllTime)],
    ['Paying customers', String(stats.payingCustomers)],
    ['Failed payments (30d)', String(stats.failed30d)],
    ['Refunds (30d)', String(stats.refunded30d)],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            mode === 'live'
              ? 'bg-success/15 text-success'
              : mode === 'test'
                ? 'bg-warning/15 text-warning-foreground dark:text-warning'
                : 'bg-muted text-muted-foreground'
          }`}
        >
          Stripe: {mode === 'off' ? 'not connected' : `${mode} mode`}
        </span>
        {mode === 'off' ? (
          <span className="text-muted-foreground">
            Add <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> to accept card
            payments. Until then plans are activated from Plan requests.
          </span>
        ) : (
          <a
            href={`${dash}/payments`}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline-offset-2 hover:underline"
          >
            Open Stripe dashboard →
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Amounts are payments confirmed by Stripe webhooks (refunded payments excluded).
      </p>

      <nav className="flex gap-1 text-sm" aria-label="Filter payments">
        {[
          ['All', ''],
          ['Succeeded', 'succeeded'],
          ['Failed', 'failed'],
          ['Refunded', 'refunded'],
        ].map(([label, v]) => (
          <Link
            key={label}
            href={v ? `/admin/payments?status=${v}` : '/admin/payments'}
            className={`rounded-full px-3 py-1.5 ${
              (filter ?? '') === v ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <TableScroller label="Payments table" hintClassName="px-4 pb-3">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Plan</th>
                <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {p.createdAt.toLocaleString('en-US', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-4 py-2.5">
                    {p.user ? (
                      <Link href={`/admin/users/${p.user.id}`} className="hover:underline">
                        {p.user.email}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">{p.stripeCustomerId ?? '—'}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {p.planId ? (plans.get(p.planId) ?? p.planId) : '—'}
                    {p.interval ? (
                      <span className="text-muted-foreground">
                        {' '}
                        · {p.interval === 'year' ? 'yearly' : 'monthly'}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                    {formatPrice(p.amountCents, p.currency)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${TONE[p.status] ?? ''}`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <span className="inline-flex items-center gap-3">
                      {p.receiptUrl ? (
                        <a
                          href={p.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-primary hover:underline"
                        >
                          Invoice
                        </a>
                      ) : null}
                      {p.status === 'succeeded' && mode !== 'off' ? (
                        <RefundButton
                          id={p.id}
                          label={formatPrice(p.amountCents, p.currency) ?? ''}
                        />
                      ) : null}
                    </span>
                  </td>
                </tr>
              ))}
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    No payments {filter ? `with status “${filter}”` : 'yet'}.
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
