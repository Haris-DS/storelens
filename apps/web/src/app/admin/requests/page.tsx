import Link from 'next/link';
import { isSuperAdmin } from '@storelens/shared';
import { RequestActions } from '@/components/admin/forms';
import { requireAdmin } from '@/lib/admin';
import { db } from '@/lib/db';

export const metadata = { title: 'Admin · Plan requests' };
export const dynamic = 'force-dynamic';

export default async function AdminRequestsPage() {
  const me = await requireAdmin();
  const canApprove = isSuperAdmin(me.role);
  const requests = await db().planRequest.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 100,
    include: { user: { select: { id: true, email: true } }, plan: { select: { name: true } } },
  });
  const pending = requests.filter((r) => r.status === 'pending');
  const done = requests.filter((r) => r.status !== 'pending');
  const fmt = (d: Date) =>
    d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Customers request a plan from the pricing page. Approving activates it for one billing
        period (renew or change it on the user’s page). With online payments, checkout completion
        will do this automatically.
      </p>
      <section className="rounded-2xl border border-border bg-card">
        <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">
          Pending ({pending.length})
        </h2>
        <ul className="divide-y divide-border">
          {pending.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
            >
              <div>
                <Link href={`/admin/users/${r.user.id}`} className="font-medium hover:underline">
                  {r.user.email}
                </Link>
                <span className="text-muted-foreground">
                  {' '}
                  → {r.plan.name} ({r.interval === 'year' ? 'yearly' : 'monthly'}) ·{' '}
                  {fmt(r.createdAt)}
                </span>
                {r.message ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">“{r.message}”</p>
                ) : null}
              </div>
              <RequestActions id={r.id} canApprove={canApprove} />
            </li>
          ))}
          {pending.length === 0 ? (
            <li className="px-5 py-6 text-center text-sm text-muted-foreground">
              No pending requests.
            </li>
          ) : null}
        </ul>
      </section>
      {done.length ? (
        <section className="rounded-2xl border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">History</h2>
          <ul className="divide-y divide-border text-sm">
            {done.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 px-5 py-2.5">
                <span>
                  {r.user.email} → {r.plan.name}
                </span>
                <span className="text-muted-foreground">
                  {r.status}
                  {r.decidedAt ? ` · ${fmt(r.decidedAt)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
