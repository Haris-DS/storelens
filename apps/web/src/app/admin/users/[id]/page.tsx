import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UserEditor } from '@/components/admin/forms';
import { requireAdmin } from '@/lib/admin';
import { db } from '@/lib/db';

export const metadata = { title: 'Admin · User' };
export const dynamic = 'force-dynamic';

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const prisma = db();
  const [user, plans] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: {
        subscription: true,
        audits: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            status: true,
            overallScore: true,
            createdAt: true,
            store: { select: { domain: true } },
          },
        },
        planRequests: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { plan: { select: { name: true } } },
        },
      },
    }),
    prisma.plan.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }),
  ]);
  if (!user) notFound();
  const s = user.subscription;
  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="text-sm text-muted-foreground hover:text-foreground">
        ← All users
      </Link>
      <div>
        <h2 className="text-xl font-semibold">{user.email}</h2>
        <p className="text-sm text-muted-foreground">
          {user.role} · joined{' '}
          {user.createdAt.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })}
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-border bg-card p-5">
          <h3 className="mb-4 text-sm font-semibold">Account & subscription</h3>
          <UserEditor
            user={{
              id: user.id,
              status: user.status,
              isSelf: user.id === admin.id,
              plans,
              subscription: s
                ? {
                    planId: s.planId,
                    status: s.status,
                    interval: s.interval,
                    trialEndsAt: s.trialEndsAt?.toISOString() ?? null,
                    currentPeriodEnd: s.currentPeriodEnd?.toISOString() ?? null,
                    notes: s.notes,
                  }
                : null,
            }}
          />
        </section>
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold">Recent audits</h3>
            <ul className="space-y-1.5 text-sm">
              {user.audits.map((a) => (
                <li key={a.id} className="flex justify-between gap-3">
                  <Link href={`/audits/${a.id}/report`} className="truncate hover:underline">
                    {a.store.domain}
                  </Link>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {a.overallScore ?? a.status}
                  </span>
                </li>
              ))}
              {user.audits.length === 0 ? (
                <li className="text-muted-foreground">No audits yet.</li>
              ) : null}
            </ul>
          </section>
          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold">Plan requests</h3>
            <ul className="space-y-1.5 text-sm">
              {user.planRequests.map((r) => (
                <li key={r.id} className="flex justify-between gap-3">
                  <span>
                    {r.plan.name} ({r.interval})
                  </span>
                  <span className="text-muted-foreground">{r.status}</span>
                </li>
              ))}
              {user.planRequests.length === 0 ? (
                <li className="text-muted-foreground">None.</li>
              ) : null}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
