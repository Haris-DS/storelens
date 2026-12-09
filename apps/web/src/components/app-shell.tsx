import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Binoculars,
  CreditCard,
  LayoutDashboard,
  ScanSearch,
  Shield,
  ShieldCheck,
  Sparkles,
  Store,
  UserRound,
} from 'lucide-react';
import { cn } from '@storelens/ui';
import { displayName, initialsOf, NO_NAME_LABEL } from '@/lib/identity';

export type ShellSection = 'dashboard' | 'stores' | 'scans' | 'billing' | 'profile' | 'security';

const NAV: Array<{
  key: ShellSection | 'audit' | 'pricing';
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'dashboard', href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'audit', href: '/dashboard#new-audit', label: 'Run an audit', icon: ScanSearch },
  { key: 'stores', href: '/account/shopify', label: 'Store performance', icon: Store },
  { key: 'scans', href: '/account/scans', label: 'Store scans', icon: Binoculars },
  { key: 'billing', href: '/account/billing', label: 'Plan & billing', icon: CreditCard },
  { key: 'profile', href: '/account', label: 'Profile', icon: UserRound },
  { key: 'security', href: '/account/password', label: 'Security', icon: ShieldCheck },
  { key: 'pricing', href: '/pricing', label: 'Compare plans', icon: Sparkles },
];

/**
 * Customer workspace layout: sidebar navigation (horizontal tabs on mobile), the account's
 * name and plan, then the page. Separate from the admin console.
 */
export function AppShell({
  active,
  name,
  planLabel,
  isAdmin,
  title,
  description,
  actions,
  children,
}: {
  active: ShellSection;
  name: string | null;
  planLabel: string;
  isAdmin: boolean;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  // Same rule as the header menu: the name, else "Your account"; never the email address.
  const shownName = displayName(name);
  const initials = initialsOf(shownName);
  return (
    <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:py-10">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="glass hidden items-center gap-3 rounded-2xl p-3 lg:flex">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
            {initials || <UserRound className="h-5 w-5" aria-hidden />}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{shownName ?? NO_NAME_LABEL}</div>
            <div className="truncate text-xs text-muted-foreground">{planLabel}</div>
          </div>
        </div>
        <nav
          aria-label="Workspace"
          className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:mt-4 lg:flex-col lg:overflow-visible lg:px-0"
        >
          {NAV.map(({ key, href, label, icon: Icon }) => (
            <Link
              key={key}
              href={href}
              aria-current={key === active ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors',
                key === active
                  ? 'bg-primary font-semibold text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </Link>
          ))}
          {isAdmin ? (
            <Link
              href="/admin"
              className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground lg:mt-3 lg:border-t lg:border-border lg:pt-4"
            >
              <Shield className="h-4 w-4" aria-hidden /> Admin console
            </Link>
          ) : null}
        </nav>
      </aside>
      <div className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
