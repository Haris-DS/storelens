import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DeleteButton } from '@/components/admin/delete-button';
import { StaffRoleControl, UserEditor } from '@/components/admin/forms';
import { requireAdmin } from '@/lib/admin';
import { ConnectionActions } from '@/components/shopify/connection-actions';
import { StorePerformance } from '@/components/shopify/store-performance';
import { formatPrice } from '@/lib/billing';
import { snapshotOf } from '@/lib/shopify';
import { db } from '@/lib/db';
import { usdRatesFor } from '@/lib/fx';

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
        payments: { orderBy: { createdAt: 'desc' }, take: 10 },
        shopifyConnections: { orderBy: { installedAt: 'asc' } },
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
  const rates = await usdRatesFor(
    ...user.shopifyConnections.map((c) => snapshotOf(c.snapshot)?.currency),
  );
  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="text-sm text-muted-foreground hover:text-foreground">
        ← All users
      </Link>
      <div>
        <h2 className="text-xl font-semibold">
          {[user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || user.email}
        </h2>
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div>
            <dt className="inline text-muted-foreground">Email: </dt>
            <dd className="inline">{user.email}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">Phone: </dt>
            <dd className="inline">{user.phone ?? '—'}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">Store: </dt>
            <dd className="inline">
              {user.storeUrl ? (
                <a
                  href={user.storeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  {user.storeUrl.replace(/^https?:\/\//, '')}
                </a>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">Stripe: </dt>
            <dd className="inline">{user.stripeCustomerId ?? 'no card on file'}</dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">
          {user.role} · joined{' '}
          {user.createdAt.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-border bg-card p-5">
          {admin.role === 'superadmin' && user.role !== 'superadmin' && user.id !== admin.id ? (
            <div className="mb-5 border-b border-border pb-4">
              <StaffRoleControl id={user.id} role={user.role === 'admin' ? 'admin' : 'user'} />
            </div>
          ) : null}
          <h3 className="mb-4 text-sm font-semibold">Account & subscription</h3>
          <UserEditor
            user={{
              id: user.id,
              status: user.status,
              isSelf: user.id === admin.id,
              canEditBilling: admin.role === 'superadmin',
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
          {admin.role === 'superadmin' && user.role !== 'superadmin' && user.id !== admin.id ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-destructive/30 pt-4">
              <div>
                <h3 className="text-sm font-semibold text-destructive">Delete user</h3>
                <p className="text-xs text-muted-foreground">
                  Removes the account, all its reports, connected stores, scans and sign-in. Payment
                  records are kept.
                </p>
              </div>
              <DeleteButton
                url={`/api/admin/users/${user.id}`}
                what={`the account ${user.email} and all its reports`}
                confirmText={user.email}
                redirectTo="/admin/users"
                label="Delete user"
              />
            </div>
          ) : null}
        </section>
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold">Recent audits</h3>
            <ul className="space-y-1.5 text-sm">
              {user.audits.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3">
                  <Link href={`/audits/${a.id}/report`} className="truncate hover:underline">
                    {a.store.domain}
                  </Link>
                  <span className="flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground">
                    {a.overallScore ?? a.status}
                    {admin.role === 'superadmin' ? (
                      <DeleteButton
                        url={`/api/admin/audits/${a.id}`}
                        what={`the report for ${a.store.domain}`}
                        compact
                      />
                    ) : null}
                  </span>
                </li>
              ))}
              {user.audits.length === 0 ? (
                <li className="text-muted-foreground">No audits yet.</li>
              ) : null}
            </ul>
          </section>
          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold">Payments</h3>
            <ul className="space-y-1.5 text-sm">
              {user.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">
                    {p.createdAt.toLocaleDateString('en-US', { dateStyle: 'medium' })}
                  </span>
                  <span className="tabular-nums">
                    {formatPrice(p.amountCents, p.currency)} · {p.status}
                  </span>
                </li>
              ))}
              {user.payments.length === 0 ? (
                <li className="text-muted-foreground">No payments.</li>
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
      {admin.role === 'superadmin' ? (
        <section className="space-y-4">
          <h3 className="text-sm font-semibold">Connected Shopify stores</h3>
          {user.shopifyConnections.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">
              This user hasn’t connected a Shopify store.
            </p>
          ) : (
            user.shopifyConnections.map((c) => {
              const snap = snapshotOf(c.snapshot);
              return (
                <div key={c.id} className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold">{c.shopName ?? c.shopDomain}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.primaryDomain ?? c.shopDomain} · {c.status}
                        {c.themeName ? ` · Theme: ${c.themeName}` : ''}
                        {c.lastSyncedAt
                          ? ` · updated ${c.lastSyncedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`
                          : ''}
                      </div>
                    </div>
                    <ConnectionActions id={c.id} canDisconnect={false} />
                  </div>
                  <div className="mt-4">
                    {snap ? (
                      <StorePerformance snap={snap} rates={rates} />
                    ) : (
                      <p className="text-sm text-muted-foreground">No data synced yet.</p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>
      ) : null}
    </div>
  );
}
