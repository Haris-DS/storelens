import Link from 'next/link';
import { Menu } from 'lucide-react';
import { AccountNav } from './account-nav';
import { Brand } from './brand';
import { ThemeToggle } from './theme-toggle';

const NAV = [
  { href: '/demo', label: 'Live demo' },
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#lenses', label: 'Features' },
  { href: '/tools/shopify-theme-detector', label: 'Theme detector' },
  { href: '/pricing', label: 'Pricing' },
];

const navLink =
  'whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground';

/**
 * Static header shell. The account area (Sign in / Sign up vs the signed-in menu) is resolved
 * client-side by AccountNav, so prerendered pages never show a stale sign-in state.
 */
export function SiteHeader() {
  return (
    <header className="site sticky top-0 z-30 border-b border-border/60 bg-background/70 backdrop-blur-xl print:hidden">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Brand />
          <nav className="hidden items-center xl:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={navLink}>
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-1.5">
          <AccountNav />
          <ThemeToggle />
          <Link
            href="/#audit"
            className="btn-glow ml-1 hidden h-9 items-center rounded-full px-4 text-sm font-semibold sm:inline-flex"
          >
            Run free audit
          </Link>
          <details className="group relative xl:hidden">
            <summary
              className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" aria-hidden />
            </summary>
            <nav
              aria-label="Mobile"
              className="glass absolute right-0 top-11 z-40 flex w-56 flex-col rounded-2xl p-1.5"
            >
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="rounded-xl px-3 py-2 text-sm hover:bg-muted"
                >
                  {n.label}
                </Link>
              ))}
              <Link
                href="/#audit"
                className="btn-glow mt-1 rounded-xl px-3 py-2 text-center text-sm font-semibold"
              >
                Run free audit
              </Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
