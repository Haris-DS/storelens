import Link from 'next/link';
import { Container } from '@storelens/ui';
import { currentUser } from '@/lib/auth';
import { ThemeToggle } from './theme-toggle';

export async function SiteHeader() {
  const user = await currentUser().catch(() => null);
  return (
    <header className="site sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 print:hidden">
      <Container className="flex h-14 items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground text-sm">
            S
          </span>
          StoreLens
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link
            href="/#how-it-works"
            className="hidden rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground md:inline-block"
          >
            How it works
          </Link>
          <Link
            href="/#report"
            className="hidden rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground md:inline-block"
          >
            The report
          </Link>
          {user ? (
            <>
              <Link
                href="/dashboard"
                className="rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                My audits
              </Link>
              {user.role === 'admin' ? (
                <Link
                  href="/admin"
                  className="rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Admin
                </Link>
              ) : null}
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Sign in
            </Link>
          )}
          <ThemeToggle />
        </nav>
      </Container>
    </header>
  );
}
