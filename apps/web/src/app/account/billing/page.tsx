import { isStaff } from '@storelens/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, Receipt } from 'lucide-react';
import { TableScroller } from '@storelens/ui';
import { AppShell } from '@/components/app-shell';
import { BillingPortalButton } from '@/components/account/billing-portal-button';
import { PlanSummary } from '@/components/account/plan-summary';
import { formatPrice } from '@/lib/billing';
import { db } from '@/lib/db';
import { paymentsEnabled } from '@/lib/stripe';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Plan & billing' };
export const dynamic = 'force-dynamic';

const STATUS: Record<string, string> = {
  succeeded: 'text-success',
  failed: 'text-destructive',
  refunded: 'text-muted-foreground',
  pending: 'text-muted-foreground',
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const ws = await loadWorkspace('/account/billing');
  const { checkout } = await searchParams;
  const [payments, sub] = await Promise.all([
    db().payment.findMany({
      where: { userId: ws.user.id },
      orderBy: { createdAt: 'desc' },
      take: 24,
    }),
    db().subscription.findUnique({
      where: { userId: ws.user.id },
      select: { cancelAtPeriodEnd: true, currentPeriodEnd: true, stripeSubscriptionId: true },
    }),
  ]);
  const online = paymentsEnabled();
  return (
    <AppShell
      active="billing"
      name={ws.profile.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title="Plan & billing"
      description="Your plan, remaining audits, payment method and invoices."
      actions={
        <Link href="/pricing" className="btn-ghost rounded-full px-4 py-2 text-sm font-medium">
          Compare plans
        </Link>
      }
    >
      {checkout === 'success' ? (
        <p className="mb-6 flex items-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-4 text-sm">
          <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden />
          Payment received. Your plan activates as soon as Stripe confirms it — usually within a few
          seconds. Refresh if it hasn’t updated yet.
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr]">
        {ws.overview ? (
          <PlanSummary
            ent={ws.overview.ent}
            usage={ws.overview.usage}
            pendingRequest={ws.overview.pendingRequest}
          />
        ) : null}
        <section className="glass rounded-2xl p-6">
          <h2 className="text-lg font-semibold tracking-tight">Payment method</h2>
          {online && ws.profile.stripeCustomerId ? (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                Update your card, download invoices, switch or cancel your plan in the secure Stripe
                billing portal.
              </p>
              {sub?.cancelAtPeriodEnd && sub.currentPeriodEnd ? (
                <p className="mt-3 text-sm text-warning-foreground dark:text-warning">
                  Your plan is set to end on{' '}
                  {sub.currentPeriodEnd.toLocaleDateString('en-US', { dateStyle: 'medium' })}.
                </p>
              ) : null}
              <div className="mt-4">
                <BillingPortalButton />
              </div>
            </>
          ) : online ? (
            <p className="mt-1 text-sm text-muted-foreground">
              No card on file. Choose a plan on the{' '}
              <Link href="/pricing" className="text-primary underline-offset-2 hover:underline">
                pricing page
              </Link>{' '}
              to subscribe securely with Stripe.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Online card payments are coming soon. Request a plan on the{' '}
              <Link href="/pricing" className="text-primary underline-offset-2 hover:underline">
                pricing page
              </Link>{' '}
              and we’ll activate it for you.
            </p>
          )}
        </section>
      </div>

      <section className="mt-6">
        <h2 className="text-lg font-semibold tracking-tight">Payment history</h2>
        <div className="glass mt-3 overflow-hidden rounded-2xl">
          {payments.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
              <Receipt className="h-6 w-6" aria-hidden />
              No payments yet.
            </div>
          ) : (
            <TableScroller label="Payment history table" hintClassName="px-5 pb-3">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-5 py-3 font-medium">Description</th>
                    <th className="px-5 py-3 text-right font-medium">Amount</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">
                      <span className="sr-only">Invoice</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-border/60 last:border-0">
                      <td className="px-5 py-3 text-muted-foreground">
                        {p.createdAt.toLocaleDateString('en-US', { dateStyle: 'medium' })}
                      </td>
                      <td className="px-5 py-3">{p.description ?? 'StoreLens subscription'}</td>
                      <td className="px-5 py-3 text-right tabular-nums">
                        {formatPrice(p.amountCents, p.currency)}
                      </td>
                      <td className={`px-5 py-3 capitalize ${STATUS[p.status] ?? ''}`}>
                        {p.status}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {p.receiptUrl ? (
                          <a
                            href={p.receiptUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline-offset-2 hover:underline"
                          >
                            Invoice
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroller>
          )}
        </div>
      </section>
    </AppShell>
  );
}
