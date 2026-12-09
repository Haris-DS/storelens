import Link from 'next/link';
import { Card, CardContent } from '@storelens/ui';
import { WorkerStatus } from '@/components/admin/worker-status';
import { formatCents, loadOverviewStats, loadRetentionStatus, requireAdmin } from '@/lib/admin';
import { loadBusinessStats, loadPaymentStats } from '@/lib/admin-billing';
import { formatPrice } from '@/lib/billing';
import { RetentionStatusCard } from './retention-status';

export const metadata = { title: 'Admin' };
export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  // Defence in depth: the layout also checks, but layouts are not re-run on every
  // client navigation / RSC request, so each admin page guards itself.
  const me = await requireAdmin();
  const owner = me.role === 'superadmin';
  const [s, b, pay, retention] = await Promise.all([
    loadOverviewStats(),
    loadBusinessStats(),
    loadPaymentStats(),
    loadRetentionStatus(),
  ]);
  const stats = [
    { label: 'Audits (7d)', value: String(s.last7), sub: `${s.total} all time` },
    {
      label: 'Success rate (7d)',
      value: s.successRate === null ? '—' : `${s.successRate}%`,
      sub: `${s.done7} done · ${s.failed7} failed`,
      tone: s.successRate !== null && s.successRate < 90 ? 'text-destructive' : '',
    },
    {
      label: 'Avg duration (7d)',
      value: s.avgSeconds === null ? '—' : `${Math.round(s.avgSeconds)}s`,
      sub: 'target < 180s',
      tone: s.avgSeconds !== null && s.avgSeconds > 180 ? 'text-destructive' : '',
    },
    {
      label: 'LLM cost (7d)',
      value: formatCents(s.llmCostCents7),
      sub: `avg ${formatCents(s.avgLlmCostCents)} / audit`,
    },
    { label: 'New leads', value: String(s.leadsNew), sub: 'awaiting contact' },
  ];

  const business = [
    {
      label: 'Waiting for approval',
      value: String(b.pendingUsers),
      sub: 'new sign-ups to approve',
      href: '/admin/users?status=pending',
      tone: b.pendingUsers > 0 ? 'text-primary' : '',
    },
    { label: 'Registered users', value: String(b.users), sub: `${b.newUsers30d} new in 30 days` },
    { label: 'Suspended', value: String(b.suspended), sub: 'accounts blocked from audits' },
    {
      label: 'Plan requests',
      value: String(b.pendingRequests),
      sub: 'pending approval',
      href: '/admin/requests',
      tone: b.pendingRequests > 0 ? 'text-primary' : '',
    },
    {
      label: 'Audits this month',
      value: String(b.auditsThisMonth),
      sub: 'all accounts and visitors',
    },
    {
      label: 'Subscribers',
      value: String(b.byPlan.reduce((n, p) => n + p.active, 0)),
      sub: `${b.byPlan.reduce((n, p) => n + p.trialing, 0)} more in free trial`,
      href: owner ? '/admin/subscribers' : undefined,
    },
    {
      owner: true,
      label: 'Collected this month',
      value: pay.collectedThisMonth.length
        ? pay.collectedThisMonth.map((m) => formatPrice(m.cents, m.currency)).join(' + ')
        : '—',
      sub: `${pay.payingCustomers} paying customer${pay.payingCustomers === 1 ? '' : 's'} via Stripe`,
      href: '/admin/payments',
    },
    {
      owner: true,
      label: 'Recurring revenue (MRR)',
      value: b.mrrByCurrency.length
        ? b.mrrByCurrency.map((m) => formatPrice(m.cents, m.currency)).join(' + ')
        : '—',
      sub: 'active paid plans at list price',
    },
  ];

  return (
    <div className="space-y-8">
      <WorkerStatus />
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Business</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {business
            .filter((st) => owner || !('owner' in st))
            .map((st) => (
              <Card key={st.label}>
                <CardContent className="p-4">
                  <div className="text-xs text-muted-foreground">{st.label}</div>
                  <div className={`mt-1 text-2xl font-semibold tabular-nums ${st.tone ?? ''}`}>
                    {st.href ? (
                      <Link href={st.href} className="hover:underline">
                        {st.value}
                      </Link>
                    ) : (
                      st.value
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{st.sub}</div>
                </CardContent>
              </Card>
            ))}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Plan</th>
                <th className="px-4 py-2.5 text-right font-medium">In free trial</th>
                <th className="px-4 py-2.5 text-right font-medium">Active</th>
              </tr>
            </thead>
            <tbody>
              {b.byPlan.map((p) => (
                <tr key={p.planId} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-2.5">
                    <Link href="/admin/plans" className="hover:underline">
                      {p.planName}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.trialing}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.active}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Audit operations</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {stats.map((st) => (
            <Card key={st.label}>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">{st.label}</div>
                <div className={`mt-1 text-2xl font-semibold tabular-nums ${st.tone ?? ''}`}>
                  {st.value}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">{st.sub}</div>
              </CardContent>
            </Card>
          ))}
          <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-5">
            Acceptance targets (PRD Phase 1): ≥ 90% of real Shopify audits succeed, each under 3
            minutes, LLM cost logged per audit. See{' '}
            <Link href="/admin/failed" className="underline">
              failed audits
            </Link>{' '}
            for error codes.
          </p>
        </div>
        <RetentionStatusCard status={retention.status} overdue={retention.overdue} />
      </section>
    </div>
  );
}
