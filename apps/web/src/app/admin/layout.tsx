import Link from 'next/link';
import type { ReactNode } from 'react';
import { Container } from '@storelens/ui';
import { requireAdmin } from '@/lib/admin';

export const dynamic = 'force-dynamic';

/** `owner` items are visible to super admins only. */
const NAV = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/signups', label: 'Sign-ups & logins' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/subscribers', label: 'Subscribers', owner: true },
  { href: '/admin/payments', label: 'Payments', owner: true },
  { href: '/admin/requests', label: 'Plan requests' },
  { href: '/admin/plans', label: 'Plans & pricing', owner: true },
  { href: '/admin/settings', label: 'Settings', owner: true },
  { href: '/admin/audits', label: 'Audits' },
  { href: '/admin/failed', label: 'Failed audits' },
  { href: '/admin/leads', label: 'Leads' },
  { href: '/admin/checks', label: 'Checks & uplift' },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await requireAdmin();
  const owner = me.role === 'superadmin';
  return (
    <Container className="max-w-7xl py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">
          Admin{' '}
          <span className="ml-1 rounded-full bg-primary/15 px-2 py-0.5 align-middle text-xs font-semibold text-primary">
            {owner ? 'Super admin' : 'Staff'}
          </span>
        </h1>
        <nav className="flex flex-wrap gap-1 text-sm">
          {NAV.filter((n) => owner || !('owner' in n)).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </Container>
  );
}
