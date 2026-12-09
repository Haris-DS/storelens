'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutDashboard, LogOut, Shield, UserRound } from 'lucide-react';

type Me = { email: string; role: 'user' | 'admin' | 'superadmin' } | null;

const linkCls =
  'whitespace-nowrap rounded-full px-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground min-[360px]:px-3';

/**
 * Header account area. Resolved in the browser from /api/auth/me so it is correct on every
 * page, including pages prerendered at build time (where the server has no session).
 * Re-checks on navigation so signing in or out updates the header immediately.
 */
export function AccountNav() {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d: { user: Me }) => {
        if (alive) setMe(d.user);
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

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="btn-ghost inline-flex h-9 items-center gap-2 rounded-full pl-1.5 pr-3 text-sm"
      >
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold uppercase text-primary-foreground">
          {me.email.charAt(0)}
        </span>
        <span className="hidden max-w-[140px] truncate sm:inline">{me.email}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      </button>
      {open ? (
        <div
          role="menu"
          className="surface-menu fixed right-4 top-[4.25rem] z-40 w-60 rounded-2xl p-1.5 text-sm sm:absolute sm:right-0 sm:top-11"
        >
          <div className="truncate px-3 py-2 text-xs text-muted-foreground">
            Signed in as <span className="text-foreground">{me.email}</span>
          </div>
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
      ) : null}
    </div>
  );
}
