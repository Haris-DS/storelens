import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Container } from '@storelens/ui';
import { AppSidebar, type SidebarItem } from '@/components/app/sidebar';
import { loadDashboardStore } from '@/lib/analytics';
import { isEnabled } from '@/lib/features';

export const dynamic = 'force-dynamic';

/** Shell for /app/[storeId]/…: access check, store header, sidebar. Feature-flagged. */
export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ storeId: string }>;
}) {
  if (!isEnabled('appShell')) notFound();
  const { storeId } = await params;
  const lookup = await loadDashboardStore(storeId);
  if (!lookup.ok) {
    if (lookup.status === 401) redirect(`/login?next=/app/${encodeURIComponent(storeId)}`);
    notFound();
  }
  const { store } = lookup;

  const items: SidebarItem[] = [
    { segment: '', label: 'Overview' },
    ...(isEnabled('analytics') ? [{ segment: 'analytics' as const, label: 'Analytics' }] : []),
    ...(isEnabled('demographics')
      ? [{ segment: 'demographics' as const, label: 'Demographics' }]
      : []),
    { segment: 'audit', label: 'Theme Audit' },
  ];

  return (
    <Container className="py-6 lg:py-8">
      <div className="flex flex-col gap-6 lg:flex-row">
        <aside className="lg:w-52 lg:shrink-0">
          <div className="mb-3 hidden lg:block">
            <div className="truncate text-sm font-semibold">{store.domain}</div>
            <div className="text-xs text-muted-foreground">
              {store.isDemo ? 'Sample store' : store.platform}
            </div>
          </div>
          <AppSidebar storeId={store.id} items={items} />
          {store.isDemo ? (
            <p className="mt-4 hidden rounded-lg border border-border p-3 text-xs text-muted-foreground lg:block">
              You are viewing a sample store.{' '}
              <Link
                href="/"
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                Audit your own store
              </Link>{' '}
              to get a workspace with your data.
            </p>
          ) : null}
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </Container>
  );
}
