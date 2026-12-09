import Link from 'next/link';
import { cn, TableScroller } from '@storelens/ui';
import { ApprovalButtons } from '@/components/admin/approval-buttons';
import { DeleteButton } from '@/components/admin/delete-button';
import { EditLink } from '@/components/admin/edit-link';
import { requireAdmin } from '@/lib/admin';
import { db } from '@/lib/db';

export const metadata = { title: 'Admin · Sign-ups & logins' };
export const dynamic = 'force-dynamic';

const FILTERS = [
  { key: 'all', label: 'All activity', kinds: undefined },
  { key: 'signups', label: 'Sign-ups', kinds: ['signup', 'confirmed'] },
  { key: 'signins', label: 'Sign-ins', kinds: ['signin'] },
  { key: 'failed', label: 'Failed sign-ins', kinds: ['failed'] },
] as const;

const METHOD: Record<string, string> = {
  password: 'password',
  email_link: 'email link',
  google: 'Google',
};

function eventLabel(kind: string, method: string | null): { text: string; tone: string } {
  const how = method ? ` (${METHOD[method] ?? method})` : '';
  switch (kind) {
    case 'signup':
      return { text: 'Signed up — email not confirmed yet', tone: 'text-primary' };
    case 'confirmed':
      return { text: `Confirmed email — new account${how}`, tone: 'text-primary font-semibold' };
    case 'signin':
      return { text: `Signed in${how}`, tone: '' };
    case 'failed':
      return {
        text: 'Failed sign-in (wrong password or unconfirmed email)',
        tone: 'text-destructive',
      };
    default:
      return { text: kind, tone: '' };
  }
}

const STATUS: Record<string, string> = {
  pending: 'waiting for approval',
  active: 'active',
  suspended: 'suspended',
  rejected: 'rejected',
};

/** Start of the "last N days" window (outside render: reading the clock is impure). */
function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 86_400_000);
}

const when = (d: Date) =>
  d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC';

/**
 * Who signed up and who signed in, newest first, with approve / reject for sign-ups waiting
 * for approval and (super admin) delete.
 */
export default async function AdminSignupsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const admin = await requireAdmin();
  const owner = admin.role === 'superadmin';
  const { show } = await searchParams;
  const filter = FILTERS.find((f) => f.key === show) ?? FILTERS[0];
  const prisma = db();
  const since = daysAgo(7);
  const [pending, events, signups7d, signins7d] = await Promise.all([
    prisma.user.findMany({
      where: { status: 'pending' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        storeUrl: true,
        createdAt: true,
      },
    }),
    prisma.authEvent.findMany({
      where: filter.kinds ? { kind: { in: [...filter.kinds] } } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { user: { select: { id: true, status: true, role: true } } },
    }),
    prisma.authEvent.count({ where: { kind: 'confirmed', createdAt: { gte: since } } }),
    prisma.authEvent.count({ where: { kind: 'signin', createdAt: { gte: since } } }),
  ]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: 'Waiting for approval', value: pending.length },
          { label: 'New accounts (7 days)', value: signups7d },
          { label: 'Sign-ins (7 days)', value: signins7d },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{c.value}</div>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-3 text-sm font-semibold">
          Waiting for approval{pending.length ? ` (${pending.length})` : ''}
        </h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">No new sign-ups waiting.</p>
        ) : (
          <ul className="divide-y divide-border">
            {pending.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">
                    {[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {u.email}
                    {u.phone ? ` · ${u.phone}` : ''}
                    {u.storeUrl ? ` · ${u.storeUrl.replace(/^https?:\/\//, '')}` : ''} · signed up{' '}
                    {when(u.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <ApprovalButtons userId={u.id} email={u.email} />
                  <EditLink href={`/admin/users/${u.id}`} what={u.email} />
                  {owner ? (
                    <DeleteButton
                      url={`/api/admin/users/${u.id}`}
                      what={`the account ${u.email}`}
                      confirmText={u.email}
                      compact
                    />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <nav aria-label="Filter activity" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={f.key === 'all' ? '/admin/signups' : `/admin/signups?show=${f.key}`}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs',
                f.key === filter.key
                  ? 'border-primary bg-primary/10 font-semibold'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <TableScroller label="Sign-ups and logins table" hintClassName="px-4 pb-3">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">When</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">What happened</th>
                  <th className="px-4 py-2.5 font-medium">Account</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const label = eventLabel(e.kind, e.method);
                  return (
                    <tr key={e.id} className="border-b border-border/60 last:border-0">
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {when(e.createdAt)}
                      </td>
                      <td className="px-4 py-2.5">
                        {e.user ? (
                          <Link href={`/admin/users/${e.user.id}`} className="hover:underline">
                            {e.email}
                          </Link>
                        ) : (
                          e.email
                        )}
                      </td>
                      <td className={cn('px-4 py-2.5', label.tone)}>{label.text}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {e.user
                          ? (STATUS[e.user.status] ?? e.user.status)
                          : e.kind === 'signup'
                            ? 'not confirmed yet'
                            : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {e.user?.status === 'pending' ? (
                            <ApprovalButtons userId={e.user.id} email={e.email} />
                          ) : null}
                          {/* Every row: edit the account (when there is one) and delete the log entry. */}
                          <EditLink
                            href={e.user ? `/admin/users/${e.user.id}` : null}
                            what={e.email}
                            disabledReason={
                              e.kind === 'signup'
                                ? 'No account to edit yet: the email has not been confirmed'
                                : 'No account to edit: no account exists for this email'
                            }
                          />
                          {owner ? (
                            <DeleteButton
                              url={`/api/admin/auth-events/${e.id}`}
                              what={`this log entry for ${e.email} (the account itself is not deleted)`}
                              compact
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No activity recorded yet. New sign-ups and sign-ins appear here from now on.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </TableScroller>
        </div>
        <p className="text-xs text-muted-foreground">
          Last 200 events, kept for 180 days. Passwords and IP addresses are never stored.
        </p>
      </section>
    </div>
  );
}
