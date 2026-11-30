import Link from 'next/link';
import { Brand } from './brand';

export function SiteFooter() {
  return (
    <footer className="site border-t border-border/70 print:hidden">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 text-sm sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Brand />
          <p className="mt-3 max-w-sm text-muted-foreground">
            Website audit intelligence for e-commerce: evidence-based CRO, UX, analytics,
            performance and SEO findings with a prioritized plan.
          </p>
        </div>
        <nav aria-label="Product" className="flex flex-col gap-2 text-muted-foreground">
          <span className="text-xs font-medium uppercase tracking-[0.14em] text-foreground">
            Product
          </span>
          <Link href="/#audit" className="hover:text-foreground">
            Run an audit
          </Link>
          <Link href="/demo" className="hover:text-foreground">
            Live demo
          </Link>
          <Link href="/dashboard" className="hover:text-foreground">
            My audits
          </Link>
        </nav>
        <nav aria-label="Company" className="flex flex-col gap-2 text-muted-foreground">
          <span className="text-xs font-medium uppercase tracking-[0.14em] text-foreground">
            Trust
          </span>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
          <Link href="/bot" className="hover:text-foreground">
            About our crawler
          </Link>
        </nav>
      </div>
      <div className="border-t border-border/70">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-muted-foreground sm:px-6">
          © {new Date().getFullYear()} StoreLens
        </p>
      </div>
    </footer>
  );
}
