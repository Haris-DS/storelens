import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileDown,
  Gauge,
  Globe,
  ListChecks,
  MonitorPlay,
  MousePointerClick,
  ScanSearch,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Users,
} from 'lucide-react';
import { buildLenses, type CategoryScoreMap } from '@storelens/analytics';
import { ALL_CHECKS } from '@storelens/checks';
import { AuditForm } from '@/components/audit-form';
import { AnalyticsPreview } from '@/components/landing/analytics-preview';
import { DemoTeaser, type TeaserIssue } from '@/components/landing/demo-teaser';
import { Faq } from '@/components/landing/faq';
import { PricingSection } from '@/components/pricing/pricing-section';
import { HeroConsole } from '@/components/landing/hero-console';
import { HeroLines } from '@/components/landing/hero-lines';
import { loadDemoReport } from '@/lib/demo-report';
import { buildIssueItems, sortIssues, SEVERITY_META } from '@/lib/report-model';

const JOURNEY = [
  { icon: Sparkles, title: 'Discover', body: 'See what a professional audit reveals.' },
  { icon: MonitorPlay, title: 'Explore the demo', body: 'Click through a full sample report.' },
  { icon: Globe, title: 'Enter a URL', body: 'Any public Shopify store — no install.' },
  {
    icon: ScanSearch,
    title: 'Run the audit',
    body: 'A real browser visits key pages on mobile and desktop.',
  },
  { icon: ListChecks, title: 'Reveal insights', body: 'Scores, issues and evidence, prioritized.' },
  { icon: FileDown, title: 'Get the report', body: 'Share by link or download as PDF.' },
  { icon: MousePointerClick, title: 'Take action', body: 'A 14-day roadmap and test ideas.' },
];

const LENSES = [
  {
    icon: ShoppingCart,
    name: 'CRO',
    title: 'Conversion optimization',
    points: [
      'Product page clarity and add-to-cart reach',
      'Trust and reassurance near the button',
      'Cart drawer, express pay, order-value levers',
    ],
  },
  {
    icon: MousePointerClick,
    name: 'UX',
    title: 'User experience',
    points: [
      'Navigation, search and collection filters',
      'Mobile tap targets and sticky buy bar',
      'Above-the-fold value proposition',
    ],
  },
  {
    icon: BarChart3,
    name: 'Analytics',
    title: 'Tracking & measurement',
    points: [
      'GA4 / Tag Manager presence',
      'Ad pixels and behaviour analytics',
      'Gaps that block confident CRO decisions',
    ],
  },
  {
    icon: Gauge,
    name: 'Performance',
    title: 'Speed & stability',
    points: [
      'Core Web Vitals from PageSpeed Insights',
      'Layout shift and page weight',
      'Third-party script bloat',
    ],
  },
  {
    icon: Search,
    name: 'SEO',
    title: 'Search fundamentals',
    points: [
      'Titles, meta descriptions, headings',
      'Product structured data and canonicals',
      'Image alt text and social previews',
    ],
  },
  {
    icon: Users,
    name: 'Audience',
    title: 'Audience hypotheses',
    points: [
      'Likely geography, price positioning, interests',
      'Each with evidence and a confidence level',
      'Clearly separated from real analytics data',
    ],
  },
];

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  // The hero visual and the demo explorer show the sample store from the live demo.
  const { data, insights } = loadDemoReport();
  const items = sortIssues(buildIssueItems(data.findings));
  const lenses = buildLenses(
    data.categoryScores as unknown as CategoryScoreMap | null,
    insights.signals,
  );
  const issues = items.filter((i) => i.severity);
  const heroIssues = issues
    .filter((i) => i.severity === 'critical' || i.severity === 'high')
    .slice(0, 2)
    .map((i) => ({
      title: i.finding.title,
      severity: i.severity === 'critical' ? ('Critical' as const) : ('High' as const),
    }));
  const teaser: TeaserIssue[] = issues
    .filter((i) => i.severity === 'critical' || i.severity === 'high' || i.severity === 'medium')
    .map((i) => ({
      id: i.finding.id,
      title: i.finding.title,
      severity: SEVERITY_META[i.severity as 'critical' | 'high' | 'medium']
        .label as TeaserIssue['severity'],
      lens: {
        cro: 'CRO',
        ux: 'UX',
        performance: 'Performance',
        analytics: 'Analytics',
        seo: 'SEO',
      }[i.lens],
      why: i.finding.whyItMatters,
      observation: i.finding.summary,
      fix: i.finding.fixGuide.what,
      impact: i.finding.impact,
      effort: i.finding.effort,
    }));

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/70">
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-70 [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)]"
          aria-hidden
        />
        <HeroLines />
        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary" aria-hidden />
              Website audit intelligence
            </span>
            <h1 className="mt-5 text-balance text-[2.6rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              Your website has problems.{' '}
              <span className="font-display font-normal italic text-gold">
                Let’s find the ones costing you conversions.
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-lg text-muted-foreground">
              A CRO-grade audit in about two minutes: every issue backed by evidence, scored across
              CRO, UX, analytics, performance and SEO — with a prioritized plan to fix it.
            </p>
            <div id="audit" className="mt-8 max-w-xl scroll-mt-24">
              <AuditForm siteKey={siteKey} />
            </div>
            <Link
              href="/demo"
              className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-foreground underline-offset-4 hover:underline"
            >
              <MonitorPlay className="h-4 w-4 text-primary" aria-hidden /> Explore the live demo
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          <HeroConsole
            data={{
              domain: data.store.domain,
              overall: data.audit.overallScore,
              lenses: lenses.map((l) => ({ short: l.short, score: l.score })),
              issues: heroIssues,
            }}
          />
        </div>
      </section>

      {/* Journey */}
      <section id="how-it-works" className="scroll-mt-16 border-b border-border/70">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">
              How it works
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              From URL to action plan,{' '}
              <span className="font-display font-normal italic text-gold">in one sitting.</span>
            </h2>
          </div>
          <ol className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-7">
            {JOURNEY.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="bg-card p-5">
                <div className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-primary" aria-hidden />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </div>
                <h3 className="mt-4 text-sm font-semibold">{title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Demo explorer */}
      <section className="border-b border-border/70 bg-surface-2">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">
              Live demo
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Not a screenshot.{' '}
              <span className="font-display font-normal italic text-gold">The real report.</span>
            </h2>
            <p className="mt-4 text-muted-foreground">
              Explore the same dashboard you get for your own store: severity filters, evidence, why
              each issue matters, the fix and its effort. The sample store is fictional; the checks,
              scoring and fix guides are the real ones.
            </p>
            <ul className="mt-6 space-y-2 text-sm">
              {[
                'Overall and per-lens scores',
                'Issues ranked Critical → Low',
                'CRO, analytics, performance and SEO intelligence',
                '14-day roadmap and A/B test ideas',
              ].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> {t}
                </li>
              ))}
            </ul>
            <Link
              href="/demo"
              className="mt-7 inline-flex h-11 items-center gap-2 rounded-xl bg-foreground px-5 text-sm font-semibold text-background hover:opacity-90"
            >
              Explore the live demo <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <DemoTeaser issues={teaser} />
        </div>
      </section>

      {/* Sample analytics */}
      <AnalyticsPreview />

      {/* Lenses */}
      <section id="lenses" className="scroll-mt-16 border-b border-border/70">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">
              What we analyze
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Five lenses, {ALL_CHECKS.length}+ checks,{' '}
              <span className="font-display font-normal italic text-gold">one priority list.</span>
            </h2>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LENSES.map(({ icon: Icon, name, title, points }) => (
              <article
                key={name}
                className="group rounded-2xl border border-border bg-card p-6 shadow-elevated transition-colors hover:border-foreground/20"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface-2 text-primary">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      {name}
                    </div>
                    <h3 className="font-semibold">{title}</h3>
                  </div>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" />
                      {p}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Principles */}
      <section className="border-b border-border/70 bg-surface-2">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <ShieldCheck className="h-7 w-7 text-primary" aria-hidden />
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">Evidence over opinions.</h2>
            <p className="mt-3 text-muted-foreground">
              A short list of accurate findings beats a long list of generic advice.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              [
                'Proof for every finding',
                'The element, a screenshot crop and the measurement behind it.',
              ],
              [
                'Never guessed',
                'What we cannot verify is marked “not verifiable” and left out of the score.',
              ],
              [
                'Hypotheses, labelled',
                'Audience insights carry confidence levels; real demographics need analytics.',
              ],
              [
                'No promised uplift',
                'We do not invent conversion lifts without your baseline data.',
              ],
            ].map(([t, b]) => (
              <li key={t} className="rounded-2xl border border-border bg-card p-5">
                <div className="text-sm font-semibold">{t}</div>
                <p className="mt-1 text-sm text-muted-foreground">{b}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-16 border-b border-border/70">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">Pricing</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Plans that grow{' '}
              <span className="font-display font-normal italic text-gold">with your store.</span>
            </h2>
            <p className="mt-3 text-muted-foreground">
              Every plan includes the full evidence-based audit. Higher plans add audience, market
              and revenue intelligence, PDF reports and more audits.
            </p>
          </div>
          <div className="mt-10">
            <PricingSection />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-16 border-b border-border/70 bg-surface-2">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <Faq />
        </div>
      </section>

      {/* Final CTA */}
      <section>
        <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
            Find out what’s{' '}
            <span className="font-display font-normal italic text-gold">
              holding your store back.
            </span>
          </h2>
          <p className="mt-4 text-muted-foreground">Free · about 2 minutes · public pages only.</p>
          <Link
            href="#audit"
            className="mt-8 inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Run free audit <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>
    </>
  );
}
