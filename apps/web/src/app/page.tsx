import {
  CalendarDays,
  CheckCircle2,
  Eye,
  FileDown,
  FlaskConical,
  Gauge,
  Lock,
  ScanSearch,
  ShieldCheck,
  Target,
  Users,
  Wrench,
} from 'lucide-react';
import { ALL_CHECKS } from '@storelens/checks';
import { CHECK_CATEGORIES, CHECK_CATEGORY_LABELS } from '@storelens/shared';
import { Badge, Card, CardContent, Container, ScoreRing } from '@storelens/ui';
import { AuditForm } from '@/components/audit-form';

const REPORT_SECTIONS = [
  {
    icon: Target,
    title: 'Executive summary',
    body: 'Score, verdict, the biggest conversion barriers, what already works — and the limits of what a public crawl can tell you.',
  },
  {
    icon: Users,
    title: 'Audience & demographic hypotheses',
    body: 'Likely geography, price sensitivity, gender focus, life stage, interests and motivations — each with evidence and a confidence level.',
  },
  {
    icon: Gauge,
    title: 'P0–P3 prioritized opportunities',
    body: 'Every issue ranked by Impact × Confidence × Ease, with the reasoning shown — critical barriers first.',
  },
  {
    icon: CalendarDays,
    title: '14-day CRO roadmap',
    body: 'Quick critical fixes in days 1–3, high-impact wins by day 7, larger changes and the first test by day 14.',
  },
  {
    icon: FlaskConical,
    title: 'A/B test ideas',
    body: 'Hypotheses with primary and guardrail metrics for the changes worth testing rather than just shipping.',
  },
  {
    icon: Wrench,
    title: 'Evidence & fix steps',
    body: 'A screenshot crop and measurement for every finding, plus steps for your platform, a free option and an app option.',
  },
];

const STEPS = [
  {
    icon: ScanSearch,
    title: 'Enter a store URL',
    body: 'Any public Shopify store — yours, a client’s or a competitor’s. No install, no login.',
  },
  {
    icon: Eye,
    title: 'We audit it like a CRO specialist',
    body: `A real browser visits the home, collection, product and cart pages on mobile and desktop, measures speed and runs ${ALL_CHECKS.length} conversion and AOV checks.`,
  },
  {
    icon: FileDown,
    title: 'Get the report and the plan',
    body: 'Scores, audience hypotheses, a prioritized roadmap and test ideas — shareable by link and downloadable as PDF.',
  },
];

/** Static product preview for the hero (illustrative sample data, labelled as such). */
function ReportPreview() {
  const bars = [
    ['Product page', 58],
    ['Trust', 72],
    ['Speed', 41],
    ['Cart & checkout', 66],
    ['Mobile UX', 50],
  ] as const;
  return (
    <div className="relative">
      <div
        className="absolute -inset-4 -z-10 rounded-3xl bg-gradient-to-br from-primary/20 via-primary/5 to-transparent blur-2xl"
        aria-hidden
      />
      <Card className="overflow-hidden shadow-xl">
        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Sample report</span>
          <span>illustrative data</span>
        </div>
        <CardContent className="space-y-4 p-5">
          <div className="flex items-center gap-4">
            <ScoreRing score={61} size={96} strokeWidth={9} label="Sample CRO score" />
            <div className="min-w-0 flex-1 space-y-1.5">
              {bars.map(([label, v]) => (
                <div key={label} className="flex items-center gap-2 text-xs">
                  <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${v}%`, background: 'var(--chart-1, var(--primary))' }}
                    />
                  </span>
                  <span className="w-6 text-right tabular-nums">{v}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex items-start gap-2 rounded-lg border border-border p-2.5">
              <Badge tone="bad">P0</Badge>
              <span>Add-to-cart button is below the fold on mobile</span>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-border p-2.5">
              <Badge tone="warn">P1</Badge>
              <span>No shipping or returns information near the button</span>
            </div>
          </div>
          <div className="rounded-lg bg-primary/5 p-3 text-xs">
            <div className="mb-1 flex items-center gap-2 font-semibold">
              <Users className="h-3.5 w-3.5 text-primary" aria-hidden /> Audience hypothesis
              <Badge tone="warn">Medium confidence</Badge>
            </div>
            <p className="text-muted-foreground">
              Mid-market price point, home market most likely the United Kingdom. Evidence: GBP
              prices, en-GB storefront, “free UK delivery”.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function HomePage() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return (
    <>
      <section className="relative overflow-hidden border-b border-border/70">
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_20%_0%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]"
          aria-hidden
        />
        <Container className="grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <Badge tone="info" className="mb-4">
              CRO intelligence for e-commerce
            </Badge>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              See exactly why your store isn’t converting — and what to fix first
            </h1>
            <p className="mt-4 max-w-xl text-pretty text-lg text-muted-foreground">
              A professional conversion audit in about two minutes: evidence-backed findings,
              audience hypotheses, a P0–P3 priority plan, a 14-day roadmap and A/B test ideas.
            </p>
            <div id="audit" className="mt-8 max-w-xl scroll-mt-24">
              <AuditForm siteKey={siteKey} />
            </div>
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {['Free to start', 'No install or login', 'Public pages only', 'PDF export'].map(
                (t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> {t}
                  </li>
                ),
              )}
            </ul>
          </div>
          <ReportPreview />
        </Container>
      </section>

      <section id="how-it-works" className="scroll-mt-16">
        <Container className="py-16">
          <h2 className="text-center text-3xl font-semibold tracking-tight">How it works</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <div key={title} className="relative rounded-2xl border border-border bg-card p-6">
                <span className="absolute right-5 top-5 text-4xl font-semibold text-muted/80 tabular-nums">
                  {i + 1}
                </span>
                <Icon className="h-6 w-6 text-primary" aria-hidden />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      <section id="report" className="scroll-mt-16 border-y border-border/70 bg-muted/40">
        <Container className="py-16">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight">What’s in the report</h2>
            <p className="mt-2 text-muted-foreground">
              Structured like a senior CRO consultant’s audit — from the executive summary down to
              the exact element to change.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {REPORT_SECTIONS.map(({ icon: Icon, title, body }) => (
              <Card key={title}>
                <CardContent className="p-5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </Container>
      </section>

      <section id="checks" className="scroll-mt-16">
        <Container className="py-16">
          <h2 className="text-3xl font-semibold tracking-tight">
            {ALL_CHECKS.length} checks in 7 areas
          </h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Scored 0–100 and weighted toward the product page, where most purchase decisions happen.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CHECK_CATEGORIES.map((cat) => {
              const checks = ALL_CHECKS.filter((c) => c.category === cat);
              return (
                <div key={cat} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium">{CHECK_CATEGORY_LABELS[cat]}</h3>
                    <span className="text-xs text-muted-foreground">{checks.length} checks</span>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {checks.slice(0, 3).map((c) => (
                      <li key={c.id} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                          aria-hidden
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

      <section className="border-t border-border/70 bg-muted/40">
        <Container className="grid gap-8 py-16 lg:grid-cols-2">
          <div>
            <ShieldCheck className="h-7 w-7 text-primary" aria-hidden />
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">Honest by design</h2>
            <p className="mt-2 text-muted-foreground">
              A smaller report with accurate findings beats a long list of generic advice.
            </p>
          </div>
          <ul className="space-y-3 text-sm">
            {[
              'Every finding links to the element, screenshot and measurement behind it.',
              'Anything we cannot verify is marked “not detectable” and excluded from the score — never guessed.',
              'Audience insights are labelled as hypotheses with confidence levels. Real visitor demographics need analytics, and we say so.',
              'We never promise a specific conversion lift without your baseline data.',
            ].map((t) => (
              <li key={t} className="flex gap-3 rounded-xl border border-border bg-card p-4">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section>
        <Container className="py-16">
          <div className="mx-auto max-w-2xl rounded-3xl border border-primary/30 bg-primary/5 p-8 text-center">
            <h2 className="text-2xl font-semibold tracking-tight">Audit a store now</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Free · about 2 minutes · we only read public pages.
            </p>
            <a
              href="#audit"
              className="mt-5 inline-flex h-11 items-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Start your audit
            </a>
          </div>
        </Container>
      </section>
    </>
  );
}
