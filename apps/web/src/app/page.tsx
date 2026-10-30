import { CheckCircle2, Eye, ListChecks, Wrench } from 'lucide-react';
import { ALL_CHECKS } from '@storelens/checks';
import { CHECK_CATEGORIES, CHECK_CATEGORY_LABELS } from '@storelens/shared';
import { Card, CardContent, Container } from '@storelens/ui';
import { AuditForm } from '@/components/audit-form';

const PILLARS = [
  {
    icon: Eye,
    title: 'Evidence, not opinions',
    body: 'Every finding shows the exact element, a screenshot crop and the measurement. Anything we cannot verify is marked “not detectable” — never guessed.',
  },
  {
    icon: Wrench,
    title: 'Shopify fix steps',
    body: 'Instructions reference the theme editor, sections, blocks and settings you actually have — plus a free option and an app-category option.',
  },
  {
    icon: ListChecks,
    title: 'Prioritized for revenue',
    body: 'Findings are ranked by impact, effort and confidence so you start with the quick wins and the biggest AOV levers.',
  },
];

export default function HomePage() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return (
    <>
      <section className="border-b border-border/70 bg-gradient-to-b from-primary/5 to-transparent">
        <Container className="py-16 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-primary">
              Shopify conversion audit
            </p>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              Find out exactly why visitors leave your store — and how to fix it
            </h1>
            <p className="mt-4 text-pretty text-lg text-muted-foreground">
              We crawl your store on mobile and desktop, run {ALL_CHECKS.length} conversion and
              average-order-value checks, and hand you a prioritized report with proof and
              step-by-step fixes written for store owners.
            </p>
          </div>
          <div className="mx-auto mt-8 max-w-xl">
            <AuditForm siteKey={siteKey} />
          </div>
        </Container>
      </section>

      <section>
        <Container className="py-14">
          <div className="grid gap-4 md:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, body }) => (
              <Card key={title}>
                <CardContent className="p-5">
                  <Icon className="mb-3 h-5 w-5 text-primary" aria-hidden="true" />
                  <h2 className="font-semibold">{title}</h2>
                  <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-t border-border/70 bg-muted/40">
        <Container className="py-14">
          <h2 className="text-2xl font-semibold tracking-tight">What we check</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Seven categories scored 0–100, weighted toward the product page where most purchase
            decisions happen.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CHECK_CATEGORIES.map((cat) => {
              const checks = ALL_CHECKS.filter((c) => c.category === cat);
              return (
                <div key={cat} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium">{CHECK_CATEGORY_LABELS[cat]}</h3>
                    <span className="text-xs text-muted-foreground">{checks.length} checks</span>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {checks.slice(0, 3).map((c) => (
                      <li key={c.id} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <span>{c.title}</span>
                      </li>
                    ))}
                    {checks.length > 3 ? (
                      <li className="text-xs">+ {checks.length - 3} more</li>
                    ) : null}
                  </ul>
                </div>
              );
            })}
          </div>
        </Container>
      </section>
    </>
  );
}
