import Link from 'next/link';
import { requireAdmin } from '@/lib/admin';
import { listUsers } from '@/lib/admin-billing';

export const metadata = { title: 'Admin · Users' };
export const dynamic = 'force-dynamic';

const fmt = (d: Date | null) =>
  d ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin();
  const { q } = await searchParams;
  const users = await listUsers(q?.trim() || null);
  return (
    <div className="space-y-4">
      <form className="flex max-w-md gap-2" action="/admin/users">
        <label htmlFor="user-q" className="sr-only">
          Search users
        </label>
        <input
          id="user-q"
          name="q"
          defaultValue={q ?? ''}
          placeholder="Search email, name, phone or store"
          className="h-9 flex-1 rounded-lg border border-input bg-card px-3 text-sm"
        />
        <button className="h-9 rounded-lg border border-border px-3 text-sm hover:bg-muted">
          Search
        </button>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-4 py-2.5 font-medium">User</th>
              <th className="px-4 py-2.5 font-medium">Account</th>
              <th className="px-4 py-2.5 font-medium">Plan</th>
              <th className="px-4 py-2.5 font-medium">Subscription</th>
              <th className="px-4 py-2.5 text-right font-medium">Audits (month)</th>
              <th className="px-4 py-2.5 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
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
                    className={
                      u.status === 'suspended' ? 'text-destructive' : 'text-muted-foreground'
                    }
                  >
                    {u.status}
                  </span>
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
              </tr>
            ))}
            {users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No users found.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
