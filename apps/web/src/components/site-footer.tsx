import Link from 'next/link';
import { AuditLink } from '@/components/audit-link';
import { ArrowRight } from 'lucide-react';
import { Brand } from './brand';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      ['/#audit', 'Run an audit'],
      ['/demo', 'Live demo'],
      ['/#lenses', 'Features'],
      ['/pricing', 'Pricing'],
      ['/tools/shopify-theme-detector', 'Shopify theme detector'],
      ['/#services', 'Roadmap'],
    ],
  },
  {
    title: 'Account',
    links: [
      ['/login', 'Sign in'],
      ['/login?mode=signup', 'Create account'],
      ['/dashboard', 'My audits'],
      ['/account', 'Plan & billing'],
    ],
  },
  {
    title: 'Trust',
    links: [
      ['/#trust', 'How we audit'],
      ['/bot', 'About our crawler'],
      ['/privacy', 'Privacy'],
      ['/terms', 'Terms'],
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="site relative overflow-hidden border-t border-border/60 print:hidden">
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[420px] bg-[radial-gradient(70%_80%_at_50%_100%,var(--beam),transparent_70%)]"
        aria-hidden
      />
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 text-sm sm:px-6 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Brand />
          <p className="font-heading mt-5 max-w-sm text-2xl leading-tight">
            Evidence-based audits for stores that want to{' '}
            <span className="text-glow">sell more</span>.
          </p>
          <AuditLink className="btn-glow mt-6 inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold">
            Run free audit <ArrowRight className="h-4 w-4" aria-hidden />
          </AuditLink>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="flex flex-col">
            <span className="font-heading mb-1 text-lg text-foreground">{c.title}</span>
            {c.links.map(([href, label]) =>
              href === '/#audit' ? (
                <AuditLink
                  key={href}
                  className="py-2 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {label}
                </AuditLink>
              ) : (
                <Link
                  key={href}
                  href={href}
                  className="py-2 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {label}
                </Link>
              ),
            )}
          </nav>
        ))}
      </div>
      <div className="border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pb-24 pt-5 text-xs text-muted-foreground sm:px-6 lg:pb-5 lg:pr-24">
          <p>© {new Date().getFullYear()} StoreLens</p>
          <p>Read-only audits · No install · Public pages only</p>
        </div>
      </div>
    </footer>
  );
}
