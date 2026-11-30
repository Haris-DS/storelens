'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, ClipboardCheck, LayoutDashboard, Users } from 'lucide-react';
import { cn } from '@storelens/ui';

export interface SidebarItem {
  /** Path segment under /app/[storeId] ('' = overview). */
  segment: '' | 'analytics' | 'demographics' | 'audit';
  label: string;
}

const ICONS = {
  '': LayoutDashboard,
  analytics: BarChart3,
  demographics: Users,
  audit: ClipboardCheck,
} as const;

/**
 * App navigation: a vertical sidebar from `lg`, a horizontally scrolling tab bar below it
 * (no hidden drawer: every section stays one tap away on a phone).
 */
export function AppSidebar({ storeId, items }: { storeId: string; items: SidebarItem[] }) {
  const pathname = usePathname();
  const base = `/app/${storeId}`;
  return (
    <nav aria-label="Dashboard sections" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      <ul className="flex gap-1 lg:flex-col">
        {items.map((item) => {
          const href = item.segment ? `${base}/${item.segment}` : base;
          const active = item.segment ? pathname.startsWith(href) : pathname === base;
          const Icon = ICONS[item.segment];
          return (
            <li key={item.segment || 'overview'}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors',
                  active
                    ? 'bg-primary/10 font-medium text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
