import Link from 'next/link';
import type { ReactNode } from 'react';
import { Container } from '@storelens/ui';
import { requireAdmin } from '@/lib/admin';

export const dynamic = 'force-dynamic';

const NAV = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/payments', label: 'Payments' },
  { href: '/admin/requests', label: 'Plan requests' },
  { href: '/admin/plans', label: 'Plans & pricing' },
  { href: '/admin/settings', label: 'Settings' },
  { href: '/admin/audits', label: 'Audits' },
  { href: '/admin/failed', label: 'Failed audits' },
  { href: '/admin/leads', label: 'Leads' },
  { href: '/admin/checks', label: 'Checks & uplift' },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <Container className="max-w-7xl py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Admin</h1>
        <nav className="flex flex-wrap gap-1 text-sm">
          {NAV.map((n) => (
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
