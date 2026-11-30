import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { Brand } from './brand';
import { ThemeToggle } from './theme-toggle';

const navLink =
  'rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

export async function SiteHeader() {
  const user = await currentUser().catch(() => null);
  return (
    <header className="site sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65 print:hidden">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Brand />
          <nav className="hidden items-center gap-0.5 md:flex" aria-label="Main">
            <Link href="/demo" className={navLink}>
              Live demo
            </Link>
            <Link href="/#how-it-works" className={navLink}>
              How it works
            </Link>
            <Link href="/#lenses" className={navLink}>
              What we analyze
            </Link>
            <Link href="/pricing" className={navLink}>
              Pricing
            </Link>
          </nav>
        </div>
        <nav className="flex items-center gap-1" aria-label="Account">
          {user ? (
            <>
              <Link href="/dashboard" className={navLink}>
                My audits
              </Link>
              <Link href="/account" className={`${navLink} hidden sm:inline-block`}>
                Account
              </Link>
              {user.role === 'admin' ? (
                <Link href="/admin" className={`${navLink} hidden sm:inline-block`}>
                  Admin
                </Link>
              ) : null}
              <form action="/auth/signout" method="post" className="hidden sm:block">
                <button type="submit" className={navLink}>
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <Link href="/login" className={navLink}>
              Sign in
            </Link>
          )}
          <ThemeToggle />
          <Link
            href="/#audit"
            className="ml-1 hidden h-9 items-center rounded-lg bg-foreground px-3.5 text-sm font-medium text-background transition-opacity hover:opacity-90 sm:inline-flex"
          >
            Run audit
          </Link>
        </nav>
      </div>
    </header>
  );
}
