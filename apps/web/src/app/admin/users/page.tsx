import Link from 'next/link';
import { cn, TableScroller } from '@storelens/ui';
import { ApprovalButtons } from '@/components/admin/approval-buttons';
import { DeleteButton } from '@/components/admin/delete-button';
import { requireAdmin } from '@/lib/admin';
import { listUsers } from '@/lib/admin-billing';
import { db } from '@/lib/db';

const STATUS_LABEL: Record<string, string> = {
  pending: 'waiting for approval',
  active: 'active',
  suspended: 'suspended',
  rejected: 'rejected',
};

export const metadata = { title: 'Admin · Users' };
export const dynamic = 'force-dynamic';

const fmt = (d: Date | null) =>
  d ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const admin = await requireAdmin();
  const owner = admin.role === 'superadmin';
  const { q, status } = await searchParams;
  const onlyPending = status === 'pending';
  const [users, pendingCount] = await Promise.all([
    listUsers(q?.trim() || null, new Date(), onlyPending ? 'pending' : undefined),
    db().user.count({ where: { status: 'pending' } }),
  ]);
  const tab = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1.5 text-xs',
      active
        ? 'border-primary bg-primary/10 font-semibold'
        : 'border-border text-muted-foreground hover:text-foreground',
    );
  return (
    <div className="space-y-4">
      <nav aria-label="Filter users" className="flex flex-wrap gap-1.5">
        <Link href="/admin/users" className={tab(!onlyPending)}>
          All users
        </Link>
        <Link href="/admin/users?status=pending" className={tab(onlyPending)}>
          Waiting for approval{pendingCount ? ` (${pendingCount})` : ''}
        </Link>
      </nav>
      {onlyPending && users.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Approve to give the account access (its free trial starts now). Reject to decline it; you
          can change this later on the user&rsquo;s page.
        </p>
      ) : null}
      <form className="flex max-w-md gap-2" action="/admin/users">
        {onlyPending ? <input type="hidden" name="status" value="pending" /> : null}
        <label htmlFor="user-q" className="sr-only">
          Search users
        </label>
        <input
          id="user-q"
          name="q"
          defaultValue={q ?? ''}
          placeholder="Search email, name, phone or store"
          className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base pointer-fine:text-sm"
        />
        <button className="h-9 shrink-0 rounded-lg border border-border px-3 text-sm hover:bg-muted">
          Search
        </button>
      </form>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <TableScroller label="Users table" hintClassName="px-4 pb-3">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">User</th>
                <th className="px-4 py-2.5 font-medium">Account</th>
                <th className="px-4 py-2.5 font-medium">Plan</th>
                <th className="px-4 py-2.5 font-medium">Subscription</th>
                <th className="px-4 py-2.5 text-right font-medium">Audits (month)</th>
                <th className="px-4 py-2.5 font-medium">Joined</th>
                {owner ? <th className="px-4 py-2.5" aria-label="Actions" /> : null}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-border/60 last:border-0 hover:bg-muted/40"
                >
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">
                      {u.name ?? u.email}
                    </Link>
                    {u.name ? <div className="text-xs text-muted-foreground">{u.email}</div> : null}
                    {u.storeUrl ? (
                      <div className="text-xs text-muted-foreground">
                        {u.storeUrl.replace(/^https?:\/\//, '')}
                      </div>
                    ) : null}
                    {u.role !== 'user' ? (
                      <span className="mt-1 inline-block rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                        {u.role === 'superadmin' ? 'super admin' : 'admin'}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        u.status === 'suspended' || u.status === 'rejected'
                          ? 'text-destructive'
                          : u.status === 'pending'
                            ? 'font-semibold text-primary'
                            : 'text-muted-foreground',
                      )}
                    >
                      {STATUS_LABEL[u.status] ?? u.status}
                    </span>
                    {u.status === 'pending' ? (
                      <div className="mt-1.5">
                        <ApprovalButtons userId={u.id} email={u.email} />
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5">
                    {u.planName ?? <span className="text-muted-foreground">Free</span>}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {u.subStatus ?? '—'}
                    {u.subStatus === 'trialing' ? ` until ${fmt(u.trialEndsAt)}` : ''}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{u.auditsThisMonth}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{fmt(u.createdAt)}</td>
                  {owner ? (
                    <td className="px-4 py-2.5 text-right">
                      {u.role !== 'superadmin' && u.id !== admin.id ? (
                        <DeleteButton
                          url={`/api/admin/users/${u.id}`}
                          what={`the account ${u.email} and all its reports`}
                          confirmText={u.email}
                          compact
                        />
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
              {users.length === 0 ? (
                <tr>
                  <td
                    colSpan={owner ? 7 : 6}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    {onlyPending ? 'No sign-ups waiting for approval.' : 'No users found.'}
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
