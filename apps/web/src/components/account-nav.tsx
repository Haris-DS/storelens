'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutDashboard, LogOut, Shield, UserRound } from 'lucide-react';
import { cn } from '@storelens/ui';
import {
  accountIdentity,
  menuAccount,
  roleBadge,
  TRIGGER_FALLBACK_LABEL,
  triggerLabel,
  type MenuAccount,
} from '@/lib/identity';

/** Initials in a circle, or a person icon when no letter is usable. Decorative: the name is text. */
function Avatar({ initials, large = false }: { initials: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full bg-primary font-bold leading-none text-primary-foreground',
        large ? 'h-9 w-9 text-xs' : 'h-6 w-6 text-[10px]',
      )}
    >
      {initials || <UserRound className={large ? 'h-4 w-4' : 'h-3.5 w-3.5'} />}
    </span>
  );
}

const linkCls =
  'whitespace-nowrap rounded-full px-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground min-[360px]:px-3';

/**
 * Header account area. Resolved in the browser from /api/auth/me so it is correct on every
 * page, including pages prerendered at build time (where the server has no session).
 * Re-checks on navigation so signing in or out updates the header immediately.
 */
export function AccountNav() {
  const pathname = usePathname();
  // Only role, name and username are kept (menuAccount): the menu never shows the address.
  const [me, setMe] = useState<MenuAccount | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d: { user?: unknown }) => {
        if (alive) setMe(menuAccount(d.user));
      })
      .catch(() => {
        if (alive) setMe(null);
      });
    return () => {
      alive = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  // Reserve space while loading so the header does not jump.
  // Below sm only "Sign in" shows, so reserve its width there (132px overflowed a 320px header).
  if (me === undefined) return <span className="inline-block h-9 w-16 sm:w-[132px]" aria-hidden />;

  if (!me)
    return (
      <div className="flex items-center gap-1">
        <Link href="/login" className={linkCls}>
          Sign in
        </Link>
        <Link
          href="/login?mode=signup"
          className="btn-ghost hidden h-9 items-center rounded-full px-4 text-sm font-medium sm:inline-flex"
        >
          Sign up
        </Link>
      </div>
    );

  const identity = accountIdentity(me);
  const named = identity.source !== 'none';
  // The badge and the button text follow the role the server returned (effective role), never
  // profile metadata. Staff see their role on the button; customers see their name.
  const badge = roleBadge(me.role);
  const label = triggerLabel(me);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label === TRIGGER_FALLBACK_LABEL ? 'Account menu' : `Account menu: ${label}`}
        className="btn-ghost inline-flex h-9 items-center gap-2 rounded-full pl-1.5 pr-1.5 text-sm sm:pr-3"
      >
        <Avatar initials={identity.initials} />
        <span
          className={cn(
            'hidden max-w-[140px] truncate sm:inline',
            badge && 'text-xs font-semibold uppercase tracking-wide text-primary',
          )}
        >
          {label}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      </button>
      {open ? (
        <div className="surface-menu fixed right-4 top-[4.25rem] z-40 w-72 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5 text-sm sm:absolute sm:right-0 sm:top-11">
          {/* Name, then the role badge, then the username when there is one. */}
          <div className="mb-1 flex items-center gap-3 border-b border-border px-3 pb-3 pt-2">
            <Avatar initials={identity.initials} large />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-foreground" title={identity.primary}>
                {named ? <span className="sr-only">Signed in as </span> : null}
                {identity.primary}
              </p>
              {badge ? (
                <span className="mt-1 inline-flex rounded-full bg-primary/15 px-1.5 py-1 text-[10px] font-semibold uppercase leading-none tracking-wide text-primary">
                  {badge}
                </span>
              ) : null}
              {identity.secondary ? (
                <p
                  className="mt-0.5 truncate text-xs text-muted-foreground"
                  title={identity.secondary}
                >
                  {identity.secondary}
                </p>
              ) : null}
            </div>
          </div>
          <div role="menu" aria-label="Account">
            {[
              { href: '/dashboard', label: 'My audits', icon: LayoutDashboard },
              { href: '/account', label: 'Account & plan', icon: UserRound },
              ...(me.role !== 'user'
                ? [{ href: '/admin', label: 'Admin console', icon: Shield }]
                : []),
            ].map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-muted"
              >
                <Icon className="h-4 w-4 text-primary" aria-hidden /> {label}
              </Link>
            ))}
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                role="menuitem"
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-muted"
              >
                <LogOut className="h-4 w-4 text-muted-foreground" aria-hidden /> Sign out
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
