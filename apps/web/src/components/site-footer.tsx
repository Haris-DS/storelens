import Link from 'next/link';
import { Container } from '@storelens/ui';

export function SiteFooter() {
  return (
    <footer className="site border-t border-border/70 py-8 text-sm text-muted-foreground print:hidden">
      <Container className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {new Date().getFullYear()} StoreLens. Evidence-based conversion audits for Shopify
          stores.
        </p>
        <nav className="flex flex-wrap gap-4">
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
      </Container>
    </footer>
  );
}
