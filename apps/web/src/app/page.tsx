import Link from 'next/link';
import { Suspense } from 'react';
import { AuditLink } from '@/components/audit-link';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Lock,
  MonitorSmartphone,
  FileDown,
  Gauge,
  Globe,
  ListChecks,
  MonitorPlay,
  MousePointerClick,
  FileSearch,
  ScanSearch,
  Search,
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
import { Marquee } from '@/components/landing/marquee';
import { NightSky } from '@/components/landing/night-sky';
import { RoadmapSection } from '@/components/landing/roadmap-section';
import { SampleFindings } from '@/components/landing/sample-findings';
import { SectionHeading } from '@/components/landing/section-heading';
import { StackOrbit } from '@/components/landing/stack-orbit';
import { WorkspaceSection } from '@/components/landing/workspace-section';
import { TrustSection } from '@/components/landing/trust-section';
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

  const stats = [
    { value: `${ALL_CHECKS.length}`, label: 'Checks in the audit library', icon: ListChecks },
    { value: '5', label: 'Lenses: CRO, UX, speed, SEO, analytics', icon: ScanSearch },
    { value: '2', label: 'Devices: real mobile + desktop', icon: MonitorSmartphone },
    { value: '0', label: 'Installs or admin access', icon: Lock },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden pb-10">
        <NightSky stars={60} />
        <div className="mx-auto w-full max-w-7xl px-4 pt-16 text-center sm:px-6 sm:pt-24">
          <div className="animate-fade-up">
            <span className="eyebrow">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-gold" aria-hidden />
              Shopify CRO audit intelligence
            </span>
            <h1 className="font-heading mx-auto mt-6 max-w-5xl text-balance text-[3.1rem] leading-[0.98] sm:text-7xl lg:text-[5.4rem]">
              Find the leaks <span className="text-glow">costing your store sales</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg text-muted-foreground">
              An evidence-based audit of your store in about two minutes — every issue proven with a
              screenshot, ranked by impact, and explained so your team knows exactly what to fix.
            </p>
            <div id="audit" className="mx-auto mt-9 max-w-2xl scroll-mt-24 text-left">
              <div className="glass rim rounded-3xl p-3 sm:p-4">
                <AuditForm siteKey={siteKey} />
              </div>
            </div>
            <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {[
                [FileSearch, 'Evidence on every finding'],
                [MonitorSmartphone, 'Real mobile + desktop'],
                [Lock, 'No install, no admin access'],
              ].map(([Icon, t]) => {
                const I = Icon as typeof Sparkles;
                return (
                  <li key={t as string} className="flex items-center gap-1.5">
                    <I className="h-4 w-4 text-primary" aria-hidden /> {t as string}
                  </li>
                );
              })}
            </ul>
            <Link
              href="/demo"
              className="btn-ghost mt-7 inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold"
            >
              <MonitorPlay className="h-4 w-4 text-primary" aria-hidden /> Explore the live demo
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          {/* Device frame with the running sample audit */}
          <div className="relative mx-auto mt-16 max-w-3xl text-left">
            <div
              className="pointer-events-none absolute -inset-x-16 -bottom-10 top-10 -z-10 rounded-full bg-primary/25 blur-3xl"
              aria-hidden
            />
            <div className="glass rim rounded-[30px] p-2.5 sm:p-3.5">
              <div className="mb-2.5 flex items-center gap-1.5 px-2">
                <span className="h-2.5 w-2.5 rounded-full bg-destructive/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
                <span className="ml-3 truncate rounded-full bg-muted px-3 py-0.5 text-[11px] text-muted-foreground">
                  storelens · sample audit
                </span>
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
            <div className="glass absolute -left-6 top-24 hidden animate-float items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm shadow-xl lg:flex">
              <FileSearch className="h-4 w-4 text-primary" aria-hidden /> Evidence attached
            </div>
            <div
              className="glass absolute -right-8 top-1/2 hidden animate-float items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm shadow-xl lg:flex"
              style={{ animationDelay: '-3s' }}
            >
              <span className="h-2 w-2 rounded-full bg-destructive" aria-hidden /> Ranked Critical →
              Low
            </div>
          </div>
        </div>
      </section>

      {/* Facts strip (product facts, not customer metrics) */}
      <section className="relative">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <dl className="glass grid grid-cols-2 gap-px overflow-hidden rounded-3xl lg:grid-cols-4">
            {stats.map(({ value, label, icon: Icon }) => (
              <div key={label} className="flex items-center gap-4 p-5 sm:p-6">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <dt className="sr-only">{label}</dt>
                  <dd className="font-heading text-4xl leading-none text-glow">{value}</dd>
                  <dd className="mt-1 text-xs text-muted-foreground">{label}</dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mt-20">
        <Marquee
          words={['Conversion', 'Experience', 'Speed', 'Search', 'Trust', 'Analytics', 'Markets']}
        />
      </div>

      {/* Journey */}
      <section id="how-it-works" className="relative scroll-mt-16 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="How it works"
            title={
              <>
                From URL to action plan, <span className="text-glow">in one sitting</span>
              </>
            }
          />
          <ol className="relative mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-7">
            <span
              className="absolute left-0 right-0 top-[38px] hidden h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent lg:block"
              aria-hidden
            />
            {JOURNEY.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="relative text-center">
                <span className="relative mx-auto flex h-[76px] w-[76px] items-center justify-center rounded-full border border-primary/40 bg-background shadow-[0_0_40px_-8px_var(--beam)]">
                  <span className="absolute inset-1.5 rounded-full bg-gradient-to-br from-primary/25 to-transparent" />
                  <Icon className="relative h-6 w-6 text-primary" aria-hidden />
                  <span className="font-heading absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-gold text-xs text-background">
                    {i + 1}
                  </span>
                </span>
                <h3 className="font-heading mt-4 text-xl leading-none">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Lenses / features */}
      <section id="lenses" className="relative scroll-mt-16 overflow-hidden py-24">
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-dots opacity-30 [mask-image:radial-gradient(60%_60%_at_50%_50%,black,transparent)]"
          aria-hidden
        />
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="What we analyze"
            title={
              <>
                Five lenses, {ALL_CHECKS.length} checks,{' '}
                <span className="text-glow">one priority list</span>
              </>
            }
            lede="Each lens scores a different part of the buying journey, so you can see where shoppers drop off — and why."
          />
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LENSES.map(({ icon: Icon, name, title, points }, i) => (
              <article
                key={name}
                className={`glass group relative overflow-hidden rounded-3xl p-7 transition-transform duration-300 hover:-translate-y-1 ${i === 0 ? 'rim' : ''}`}
              >
                <div
                  className="pointer-events-none absolute -bottom-16 -right-16 h-40 w-40 rounded-full bg-primary/15 blur-2xl transition-opacity group-hover:opacity-100"
                  aria-hidden
                />
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[0_10px_30px_-10px_var(--beam)]">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="font-heading text-5xl leading-none text-foreground/[0.07]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </div>
                <div className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                  {name}
                </div>
                <h3 className="font-heading mt-1 text-2xl leading-none">{title}</h3>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {points.map((pt) => (
                    <li key={pt} className="flex gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                      {pt}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <StackOrbit />

      {/* Demo explorer */}
      <section className="relative overflow-hidden py-24">
        <NightSky stars={24} beams={false} />
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Live demo"
              title={
                <>
                  Not a screenshot. <span className="text-glow">The real report.</span>
                </>
              }
              lede="Explore the same dashboard you get for your own store: severity filters, evidence, why each issue matters, what to change and its impact. The sample store is fictional; the checks and scoring are the real ones."
            />
            <ul className="mt-6 space-y-2.5 text-sm">
              {[
                'Overall and per-lens scores',
                'Issues ranked Critical → Low',
                'CRO, analytics, performance and SEO intelligence',
                '14-day roadmap and A/B test ideas',
              ].map((t) => (
                <li key={t} className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> {t}
                </li>
              ))}
            </ul>
            <Link
              href="/demo"
              className="btn-glow mt-8 inline-flex h-12 items-center gap-2 rounded-full px-6 text-sm font-semibold"
            >
              Explore the live demo <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="glass rim rounded-3xl p-2 sm:p-3">
            <DemoTeaser issues={teaser} />
          </div>
        </div>
      </section>

      <WorkspaceSection />

      {/* Sample analytics */}
      <AnalyticsPreview />

      <TrustSection />

      <SampleFindings
        items={teaser.slice(0, 8).map((t) => ({
          id: t.id,
          title: t.title,
          severity: t.severity,
          lens: t.lens,
          why: t.why,
          fix: t.fix,
        }))}
      />

      <RoadmapSection />

      {/* Pricing */}
      <section id="pricing" className="relative scroll-mt-16 overflow-hidden py-24">
        <NightSky stars={30} beams={false} />
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Pricing"
            title={
              <>
                Plans that grow <span className="text-glow">with your store</span>
              </>
            }
            lede="Every plan includes the full evidence-based audit. Higher plans add audience, market and revenue intelligence, PDF reports and more audits."
          />
          <div className="mt-12">
            {/* Plans come from the database: stream them in so the page above never waits. */}
            <Suspense
              fallback={
                <div
                  className="min-h-[560px] rounded-2xl border border-dashed border-border"
                  aria-hidden
                />
              }
            >
              <PricingSection />
            </Suspense>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-16 py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <Faq />
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-24 sm:px-6">
        <div className="glass rim relative mx-auto max-w-6xl overflow-hidden rounded-[36px] px-6 py-20 text-center">
          <NightSky stars={36} />
          <span className="eyebrow">Ready when you are</span>
          <h2 className="font-heading mx-auto mt-5 max-w-3xl text-balance text-5xl leading-[1] sm:text-6xl">
            Find out what’s <span className="text-glow">holding your store back</span>
          </h2>
          <p className="mt-4 text-muted-foreground">
            Free first audit · about 2 minutes · public pages only.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <AuditLink className="btn-glow inline-flex h-12 items-center gap-2 rounded-full px-7 text-sm font-semibold">
              Run free audit <ArrowRight className="h-4 w-4" aria-hidden />
            </AuditLink>
            <Link
              href="/login?mode=signup"
              className="btn-ghost inline-flex h-12 items-center gap-2 rounded-full px-7 text-sm font-semibold"
            >
              Create an account
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
