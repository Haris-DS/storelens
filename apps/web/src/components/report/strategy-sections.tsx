import type { ReactNode } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  FlaskConical,
  Gauge,
  HelpCircle,
  LineChart,
  Lock,
  ShieldAlert,
  Target,
  Users,
} from 'lucide-react';
import type { AudienceProfile, Confidence } from '@storelens/analytics';
import { Badge, Card, CardContent, cn } from '@storelens/ui';
import {
  categoryLabel,
  type CroStrategy,
  type Opportunity,
  type PriorityLevel,
} from '@/lib/strategy';
import type { ExperimentInputs } from '@/lib/report-data';
import { ExperimentEstimate } from './experiment-estimate';

/** Anchor id of a finding card (matches ReportView's FindingCard ids). */
export function findingAnchor(checkId: string): string {
  return `f-${checkId.replace('.', '-')}`;
}

const LEVEL_META: Record<
  PriorityLevel,
  { label: string; tone: 'bad' | 'warn' | 'info' | 'neutral'; blurb: string }
> = {
  P0: {
    label: 'P0 · Critical',
    tone: 'bad',
    blurb: 'Confirmed barriers on high-impact elements. Fix first.',
  },
  P1: {
    label: 'P1 · High impact',
    tone: 'warn',
    blurb: 'Big upside, or solid upside for little effort.',
  },
  P2: {
    label: 'P2 · Medium',
    tone: 'info',
    blurb: 'Moderate impact, or worth validating before investing.',
  },
  P3: {
    label: 'P3 · Long-term',
    tone: 'neutral',
    blurb: 'Refinements once the bigger wins are live.',
  },
};

export function LevelBadge({ level }: { level: PriorityLevel }) {
  return <Badge tone={LEVEL_META[level].tone}>{level}</Badge>;
}

function SectionShell({
  id,
  icon,
  eyebrow,
  title,
  subtitle,
  children,
}: {
  id: string;
  icon: ReactNode;
  eyebrow: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 lg:scroll-mt-24">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </span>
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-primary">
            {eyebrow}
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
          {subtitle ? (
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Sticky in-page navigation for the report sections. */
export function ReportNav({ items }: { items: Array<{ id: string; label: string }> }) {
  return (
    <nav
      aria-label="Report sections"
      className="sticky top-16 z-20 -mx-4 overflow-x-auto border-b border-border bg-background/90 px-4 py-2 backdrop-blur print:hidden"
    >
      <ul className="flex gap-1 whitespace-nowrap text-sm">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              className="inline-block rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'bad' | 'warn' | 'good';
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-1 text-2xl font-semibold tabular-nums',
          tone === 'bad' && 'text-destructive',
          tone === 'warn' && 'text-warning-foreground',
          tone === 'good' && 'text-success-foreground dark:text-success',
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

const VERDICT: Record<
  CroStrategy['verdict'],
  { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }
> = {
  strong: { label: 'Strong foundation', tone: 'good' },
  fixable: { label: 'Fixable leaks', tone: 'warn' },
  at_risk: { label: 'Conversion at risk', tone: 'bad' },
  unknown: { label: 'Limited evidence', tone: 'neutral' },
};

export function ExecutiveSummary({
  strategy,
  score,
  gated,
}: {
  strategy: CroStrategy;
  score: number | null;
  gated: boolean;
}) {
  const s = strategy;
  return (
    <SectionShell
      id="summary"
      icon={<Target className="h-5 w-5" aria-hidden />}
      eyebrow="01 · Executive summary"
      title="Where this store stands"
    >
      <Card>
        <CardContent className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={VERDICT[s.verdict].tone}>{VERDICT[s.verdict].label}</Badge>
            {gated ? <Badge tone="neutral">Preview — top findings only</Badge> : null}
          </div>
          <p className="text-lg leading-relaxed">{s.headline}</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat
              label="CRO score"
              value={score == null ? '—' : `${score}/100`}
              hint="Weighted across 7 areas"
            />
            <Stat
              label="Critical (P0)"
              value={String(s.byLevel.P0.length)}
              tone={s.byLevel.P0.length ? 'bad' : 'good'}
              hint="Fix first"
            />
            <Stat
              label="High impact (P1)"
              value={String(s.byLevel.P1.length)}
              tone={s.byLevel.P1.length ? 'warn' : 'good'}
            />
            <Stat
              label="Evidence coverage"
              value={`${Math.round(s.coverage.ratio * 100)}%`}
              hint={`${s.coverage.verifiable} of ${s.coverage.checked} checks verifiable`}
              tone={s.coverage.ratio < 0.6 ? 'warn' : undefined}
            />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden /> Biggest conversion
                barriers
              </h3>
              {s.topIssues.length ? (
                <ul className="space-y-2 text-sm">
                  {s.topIssues.map((o) => (
                    <li key={o.finding.id} className="flex gap-2">
                      <LevelBadge level={o.level} />
                      <a href={`#${findingAnchor(o.finding.checkId)}`} className="hover:underline">
                        {o.finding.personalizedTitle ?? o.finding.title}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No failing checks were found.</p>
              )}
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> What already works
              </h3>
              {s.strengths.length ? (
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {s.strengths.map((f) => (
                    <li key={f.id}>· {f.title}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {gated
                    ? 'Unlock the full report to see every passing check.'
                    : 'No high-impact checks passed yet.'}
                </p>
              )}
            </div>
          </div>
          <details
            className="rounded-lg border border-dashed border-border p-3 text-sm"
            open={false}
          >
            <summary className="cursor-pointer font-medium">Limits of this audit</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {s.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </details>
        </CardContent>
      </Card>
    </SectionShell>
  );
}

const CONF: Record<Confidence, { label: string; tone: 'good' | 'warn' | 'neutral' }> = {
  high: { label: 'High confidence', tone: 'good' },
  medium: { label: 'Medium confidence', tone: 'warn' },
  low: { label: 'Low confidence', tone: 'neutral' },
};

export function AudienceSection({ profile }: { profile: AudienceProfile | null }) {
  return (
    <SectionShell
      id="audience"
      icon={<Users className="h-5 w-5" aria-hidden />}
      eyebrow="Audience & demographics"
      title="Who this store is selling to"
      subtitle="Built from what the store itself shows: language, currency, prices, products, copy and installed apps. These are evidence-based hypotheses, not measured visitor demographics."
    >
      {!profile ? (
        <Card>
          <CardContent className="p-5 text-sm text-muted-foreground">
            Audience signals are not available for this audit (page captures were not stored or have
            expired). Re-run the audit to generate them.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {profile.summary ? (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
              <span className="font-semibold">Working hypothesis. </span>
              {profile.summary.replace(/^Likely core customer: /, 'Likely core customer: ')}
            </div>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardContent className="p-5">
                <h3 className="mb-3 text-sm font-semibold">Observed facts</h3>
                {profile.observed.length ? (
                  <dl className="space-y-2 text-sm">
                    {profile.observed.map((o) => (
                      <div key={o.label}>
                        <dt className="text-xs text-muted-foreground">{o.label}</dt>
                        <dd className="break-words">{o.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No storefront facts could be read.
                  </p>
                )}
              </CardContent>
            </Card>
            <div className="space-y-3 lg:col-span-2">
              <h3 className="text-sm font-semibold">Audience hypotheses</h3>
              {profile.hypotheses.length ? (
                profile.hypotheses.map((h) => (
                  <Card key={h.key}>
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {h.dimension}
                        </span>
                        <Badge tone={CONF[h.confidence].tone}>{CONF[h.confidence].label}</Badge>
                      </div>
                      <p className="mt-1.5 text-sm">{h.statement}</p>
                      <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                        {h.evidence.map((e) => (
                          <li key={e}>Evidence: {e}</li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                ))
              ) : (
                <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                  The pages we captured did not contain enough evidence to form audience hypotheses.
                </p>
              )}
            </div>
          </div>
          <Card>
            <CardContent className="p-5">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <HelpCircle className="h-4 w-4 text-muted-foreground" aria-hidden /> Unknown without
                analytics
              </h3>
              <ul className="grid gap-1.5 text-sm text-muted-foreground md:grid-cols-2">
                {profile.unknowns.map((u) => (
                  <li key={u}>· {u}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </SectionShell>
  );
}

function OpportunityRow({ o }: { o: Opportunity }) {
  return (
    <li className="grid gap-2 border-b border-border/60 py-3 last:border-0 sm:grid-cols-[1fr_auto] sm:items-start">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <LevelBadge level={o.level} />
          <a href={`#${findingAnchor(o.finding.checkId)}`} className="font-medium hover:underline">
            {o.finding.personalizedTitle ?? o.finding.title}
          </a>
          <span className="text-xs text-muted-foreground">{categoryLabel(o.finding.category)}</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Why this priority: {o.reasoning}</p>
      </div>
      <div className="flex gap-1.5 text-xs tabular-nums" aria-label={`ICE score ${o.ice.score}`}>
        <span className="rounded-md bg-muted px-2 py-1" title="Impact (1–10)">
          I {o.ice.impact}
        </span>
        <span className="rounded-md bg-muted px-2 py-1" title="Confidence (1–10)">
          C {o.ice.confidence}
        </span>
        <span className="rounded-md bg-muted px-2 py-1" title="Ease (1–10)">
          E {o.ice.ease}
        </span>
        <span
          className="rounded-md bg-primary/10 px-2 py-1 font-semibold text-primary"
          title="ICE average"
        >
          {o.ice.score}
        </span>
      </div>
    </li>
  );
}

export function PrioritiesSection({ strategy }: { strategy: CroStrategy }) {
  const levels: PriorityLevel[] = ['P0', 'P1', 'P2', 'P3'];
  return (
    <SectionShell
      id="priorities"
      icon={<Gauge className="h-5 w-5" aria-hidden />}
      eyebrow="03 · Prioritized CRO opportunities"
      title="What to fix, in order"
      subtitle="ICE = Impact × Confidence × Ease, each scored 1–10 from the check’s impact, how confidently it was detected and the effort to fix. Scores are inputs to judgement, not promises of uplift."
    >
      <div className="space-y-4">
        {levels.map((l) =>
          strategy.byLevel[l].length ? (
            <Card key={l}>
              <CardContent className="p-5">
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{LEVEL_META[l].label}</h3>
                  <span className="text-xs text-muted-foreground">{LEVEL_META[l].blurb}</span>
                </div>
                <ul>
                  {strategy.byLevel[l].map((o) => (
                    <OpportunityRow key={o.finding.id} o={o} />
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null,
        )}
        {strategy.opportunities.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No failing or warning checks — nothing to prioritize.
          </p>
        ) : null}
      </div>
    </SectionShell>
  );
}

export function RoadmapSection({ strategy }: { strategy: CroStrategy }) {
  return (
    <SectionShell
      id="roadmap"
      icon={<CalendarDays className="h-5 w-5" aria-hidden />}
      eyebrow="14-day CRO roadmap"
      title="Two weeks, in order of impact"
    >
      <ol className="relative space-y-4 border-l border-border pl-6">
        {strategy.roadmap.map((step) => (
          <li key={step.days}>
            <span
              className="absolute -left-[7px] mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-background bg-primary"
              aria-hidden
            />
            <div className="text-sm font-semibold">{step.days}</div>
            <div className="text-xs text-muted-foreground">{step.focus}</div>
            {step.items.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {step.items.map((o) => (
                  <li key={o.finding.id} className="flex gap-2">
                    <LevelBadge level={o.level} />
                    <a href={`#${findingAnchor(o.finding.checkId)}`} className="hover:underline">
                      {o.finding.personalizedTitle ?? o.finding.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Nothing scheduled — move on to the next step.
              </p>
            )}
          </li>
        ))}
        <li>
          <span
            className="absolute -left-[7px] mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-background bg-success"
            aria-hidden
          />
          <div className="text-sm font-semibold">Day 14</div>
          <div className="text-xs text-muted-foreground">
            Re-run this audit and compare against your baseline metrics.
          </div>
        </li>
      </ol>
    </SectionShell>
  );
}

export function TestsSection({
  strategy,
  inputs = null,
}: {
  strategy: CroStrategy;
  /** Owner and admins only: adds "Estimate this experiment" to each test. */
  inputs?: ExperimentInputs | null;
}) {
  return (
    <SectionShell
      id="tests"
      icon={<FlaskConical className="h-5 w-5" aria-hidden />}
      eyebrow="A/B testing recommendations"
      title="Experiments worth running"
      subtitle="For changes where the outcome is uncertain. Technical and speed fixes should simply be shipped."
    >
      {strategy.tests.length ? (
        <div className={cn('grid gap-4 md:grid-cols-2', inputs && 'items-start')}>
          {strategy.tests.map((t) => (
            <Card key={t.findingId}>
              <CardContent className="space-y-2 p-5 text-sm">
                <div className="flex items-center gap-2">
                  <LevelBadge level={t.level} />
                  <span className="font-medium">{t.title}</span>
                </div>
                <p>
                  <span className="font-semibold">Hypothesis: </span>
                  {t.hypothesis}
                </p>
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">Primary metric:</span>{' '}
                  {t.primaryMetric} ·{' '}
                  <span className="font-medium text-foreground">Guardrail:</span> {t.guardrail}
                </p>
                {inputs === null ? null : t.category === 'aov_levers' ? (
                  <p className="text-xs text-muted-foreground">
                    This test is measured by order value, so an estimate from purchase rates does
                    not apply.
                  </p>
                ) : (
                  <ExperimentEstimate inputs={inputs} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No testable opportunities were found in this audit.
        </p>
      )}
    </SectionShell>
  );
}

export function MeasurementSection({ strategy }: { strategy: CroStrategy }) {
  return (
    <SectionShell
      id="measurement"
      icon={<LineChart className="h-5 w-5" aria-hidden />}
      eyebrow="Measurement & tracking"
      title="How to prove the fixes worked"
    >
      <Card>
        <CardContent className="p-5">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {strategy.measurement.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </SectionShell>
  );
}

export function LockedStrategy() {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
        <Lock className="h-5 w-5" aria-hidden />
        <p className="max-w-md">
          The prioritized P0–P3 plan, 14-day roadmap, A/B test ideas and measurement plan unlock
          with your email below — free.
        </p>
      </CardContent>
    </Card>
  );
}
