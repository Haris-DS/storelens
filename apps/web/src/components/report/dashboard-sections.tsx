import type { ReactNode } from 'react';
import {
  AlertOctagon,
  BarChart3,
  CheckCircle2,
  CircleDashed,
  Gauge,
  Info,
  Search,
  ShoppingCart,
  XCircle,
  Zap,
  Lock,
} from 'lucide-react';
import { scoreVerdict, type Lens, type SignalCheck, type SiteSignals } from '@storelens/analytics';
import { Badge, ScoreBar, ScoreDial, cn, scoreColor } from '@storelens/ui';
import type { CroStrategy } from '@/lib/strategy';
import { issueAnchor, type IssueItem, type ReportSummary } from '@/lib/report-model';
import type { ReportCoverage } from '@/lib/report-coverage';

// ---------------------------------------------------------------------------------------------
// Layout primitives

export function Panel({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article';
}) {
  return (
    <Tag className={cn('rounded-2xl border border-border bg-card shadow-elevated', className)}>
      {children}
    </Tag>
  );
}

export function DashboardSection({
  id,
  icon,
  eyebrow,
  title,
  subtitle,
  aside,
  children,
}: {
  id: string;
  icon: ReactNode;
  eyebrow: string;
  title: string;
  subtitle?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 lg:scroll-mt-24" aria-labelledby={`${id}-title`}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-primary">
            {icon}
          </span>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              {eyebrow}
            </div>
            <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight sm:text-2xl">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

const TONE_TEXT = {
  good: 'text-success-foreground dark:text-success',
  warn: 'text-warning-foreground dark:text-warning',
  bad: 'text-destructive',
  neutral: 'text-muted-foreground',
} as const;

// ---------------------------------------------------------------------------------------------
// Hero: overall score, interpretation, lenses, summary

export function ReportHero({
  domain,
  meta,
  score,
  strategy,
  lenses,
  summary,
  print,
  toolbar,
  banner,
  coverage,
  compact = false,
}: {
  domain: string;
  meta: ReactNode;
  score: number | null;
  /** Free report: only the overall score and lens cards (no issue counters). */
  compact?: boolean;
  strategy: CroStrategy;
  lenses: Lens[];
  summary: ReportSummary;
  print: boolean;
  toolbar?: ReactNode;
  banner?: ReactNode;
  /** What the audit recorded about its page views and PageSpeed data. */
  coverage?: ReportCoverage;
}) {
  const verdict = scoreVerdict(strategy.verdict === 'unknown' ? null : score);
  const scored = lenses.filter((l) => l.score != null && !l.locked);
  const weakest = [...scored].sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];
  return (
    <section
      id="overview"
      className="scroll-mt-32 lg:scroll-mt-24 space-y-4"
      aria-label="Audit overview"
    >
      <Panel className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 bg-grid opacity-60 [mask-image:radial-gradient(70%_60%_at_80%_0%,black,transparent)]"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl"
          style={{ background: 'var(--glow)' }}
          aria-hidden
        />
        <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[auto_1fr] lg:items-center">
          <div className="flex items-center gap-5 lg:flex-col lg:items-center">
            <ScoreDial
              score={score}
              label="Overall score"
              animate={!print}
              size={print ? 140 : 176}
            />
            <div className="lg:text-center">
              <div className={cn('text-sm font-semibold', TONE_TEXT[verdict.tone])}>
                {verdict.label}
              </div>
              <div className="text-xs text-muted-foreground">Overall audit score</div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {meta}
            </div>
            <h1 className="mt-2 break-all text-3xl font-semibold tracking-tight sm:text-4xl">
              {domain}
            </h1>
            <p className="mt-3 max-w-2xl text-pretty text-[15px] leading-relaxed text-foreground/90">
              {strategy.headline}
            </p>
            {weakest && weakest.score != null && weakest.score < 80 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Biggest improvement potential:{' '}
                <span className="font-medium text-foreground">{weakest.label}</span> (
                {weakest.score}/100).
              </p>
            ) : null}
            {banner}
            {toolbar}
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {lenses.map((l) => (
          <LensCard key={l.key} lens={l} />
        ))}
      </div>

      {coverage ? <CoverageSummary coverage={coverage} /> : null}

      {compact ? null : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Counter label="Issues found" value={summary.totalIssues} />
          <Counter
            label="Critical"
            value={summary.critical}
            tone={summary.critical ? 'bad' : 'good'}
          />
          <Counter
            label="High priority"
            value={summary.high}
            tone={summary.high ? 'warn' : 'good'}
          />
          <Counter label="Medium" value={summary.medium} />
          <Counter
            label="Quick wins"
            value={summary.quickWins}
            tone="accent"
            hint="High impact, low effort"
          />
          <Counter
            label="Conversion opportunities"
            value={summary.conversionOpportunities}
            tone="accent"
            hint="Critical/high on the purchase path"
          />
        </div>
      )}
    </section>
  );
}

/**
 * The audit's own record of what it covered, said once: page views captured or skipped, and why
 * speed has no PageSpeed data. Nothing is shown for what the audit did not record.
 */
export function CoverageSummary({ coverage }: { coverage: ReportCoverage }) {
  const { pageViews, speed } = coverage;
  if (!pageViews && !speed) return null;
  return (
    <p
      className="flex max-w-3xl gap-2 text-xs leading-relaxed text-muted-foreground"
      data-testid="report-coverage"
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        <span className="font-medium text-foreground">Coverage:</span>{' '}
        {pageViews ? `${pageViews.text}.` : null}
        {pageViews && speed ? ' ' : null}
        {speed ? speed.text : null}
      </span>
    </p>
  );
}

function LensCard({ lens }: { lens: Lens }) {
  if (lens.locked)
    return (
      <Panel className="flex min-w-0 flex-col justify-between border-dashed p-4">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {lens.short}
        </span>
        <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 text-primary" aria-hidden /> Paid plans
        </div>
        <a href="/pricing" className="mt-2 text-xs font-medium text-primary hover:underline">
          Unlock score →
        </a>
      </Panel>
    );
  const v = scoreVerdict(lens.score);
  return (
    <Panel className="min-w-0 p-4 transition-colors hover:border-foreground/20">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {lens.short}
        </span>
        <span className={cn('text-[11px] font-medium', TONE_TEXT[v.tone])}>{v.label}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span
          className="text-3xl font-semibold tabular-nums tracking-tight"
          style={{ color: lens.score == null ? undefined : scoreColor(lens.score) }}
        >
          {lens.score ?? '—'}
        </span>
        {lens.score != null ? <span className="text-xs text-muted-foreground">/100</span> : null}
      </div>
      <ScoreBar score={lens.score} className="mt-2" />
      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{lens.basis}</p>
    </Panel>
  );
}

function Counter({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: number;
  tone?: 'bad' | 'warn' | 'good' | 'accent';
  hint?: string;
}) {
  return (
    <Panel className="px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-0.5 text-2xl font-semibold tabular-nums',
          tone === 'bad' && 'text-destructive',
          tone === 'warn' && 'text-warning-foreground dark:text-warning',
          tone === 'good' && 'text-success-foreground dark:text-success',
          tone === 'accent' && 'text-primary',
        )}
      >
        {value}
      </div>
      {hint ? <div className="text-[11px] text-muted-foreground">{hint}</div> : null}
    </Panel>
  );
}

// ---------------------------------------------------------------------------------------------
// CRO intelligence

export function CroIntelligence({
  items,
  strategy,
}: {
  items: IssueItem[];
  strategy: CroStrategy;
}) {
  const opportunities = items
    .filter((i) => i.lens === 'cro' && (i.severity === 'critical' || i.severity === 'high'))
    .slice(0, 6);
  const strengths = strategy.strengths;
  return (
    <DashboardSection
      id="cro"
      icon={<ShoppingCart className="h-4 w-4" aria-hidden />}
      eyebrow="CRO intelligence"
      title="Conversion opportunities"
      subtitle="Barriers on the purchase path — product page, trust, cart and order value — ranked by severity. Each links to its evidence and fix."
    >
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel className="p-2">
          {opportunities.length ? (
            <ul className="divide-y divide-border">
              {opportunities.map((i) => (
                <li key={i.finding.id}>
                  <a
                    href={`#${issueAnchor(i.finding.checkId)}`}
                    className="group flex gap-3 rounded-xl p-3 transition-colors hover:bg-muted/60"
                  >
                    <AlertOctagon
                      className={cn(
                        'mt-0.5 h-4 w-4 shrink-0',
                        i.severity === 'critical'
                          ? 'text-destructive'
                          : 'text-warning-foreground dark:text-warning',
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium group-hover:underline">
                        {i.finding.personalizedTitle ?? i.finding.title}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {i.finding.personalizedWhy ?? i.finding.whyItMatters}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                        <Badge tone={i.severity === 'critical' ? 'bad' : 'warn'}>
                          {i.severity === 'critical' ? 'Critical' : 'High'}
                        </Badge>
                        <Badge tone="neutral">Impact {i.finding.impact}/5</Badge>
                        <Badge tone="neutral">Effort {i.finding.effort}/5</Badge>
                      </div>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-5 text-sm text-muted-foreground">
              No critical or high-priority barriers were found on the purchase path.
            </p>
          )}
        </Panel>
        <Panel className="p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> Already working
          </h3>
          {strengths.length ? (
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              {strengths.map((f) => (
                <li key={f.id} className="flex gap-2">
                  <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-success" />
                  {f.title}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">No high-impact checks passed yet.</p>
          )}
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
            Keep these as they are — removing them is a common cause of conversion drops after a
            theme change.
          </p>
        </Panel>
      </div>
    </DashboardSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Signal check lists (SEO / analytics)

function CheckRow({ c }: { c: SignalCheck }) {
  const Icon = c.status === 'pass' ? CheckCircle2 : c.status === 'fail' ? XCircle : CircleDashed;
  return (
    <li className="flex gap-3 p-3">
      <Icon
        className={cn(
          'mt-0.5 h-4 w-4 shrink-0',
          c.status === 'pass' && 'text-success',
          c.status === 'fail' && 'text-destructive',
          c.status === 'not_detectable' && 'text-muted-foreground',
        )}
        aria-label={
          c.status === 'pass' ? 'Passed' : c.status === 'fail' ? 'Failed' : 'Not detectable'
        }
      />
      <div className="min-w-0">
        <div className="text-sm font-medium">{c.label}</div>
        <div className="mt-0.5 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {c.detail}
        </div>
        {c.status === 'fail' ? (
          <div className="mt-1 text-xs">
            <span className="font-medium">Fix: </span>
            <span className="text-muted-foreground">{c.fix}</span>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function Unavailable({ what }: { what: string }) {
  return (
    <Panel className="p-5 text-sm text-muted-foreground">
      {what} needs the stored page captures, which are not available for this audit (older audits
      expire). Re-run the audit to generate it.
    </Panel>
  );
}

export function AnalyticsIntelligence({ signals }: { signals: SiteSignals | null }) {
  return (
    <DashboardSection
      id="analytics"
      icon={<BarChart3 className="h-4 w-4" aria-hidden />}
      eyebrow="Analytics intelligence"
      title="Tracking & measurement"
      subtitle="What this store can measure today, based on the tags that load on its public pages — and what is missing to run CRO with confidence."
    >
      {!signals ? (
        <Unavailable what="The tracking analysis" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
          <Panel className="p-5">
            <h3 className="text-sm font-semibold">Tags detected</h3>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {signals.analytics.tools.map((t) => (
                <li
                  key={t.key}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                    t.detected
                      ? 'border-success/30 bg-success/10'
                      : 'border-border text-muted-foreground',
                  )}
                  title={t.evidence ?? 'Not detected on public pages'}
                >
                  {t.detected ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <CircleDashed className="h-4 w-4 shrink-0" aria-hidden />
                  )}
                  <span className="truncate">{t.name}</span>
                  <span className="sr-only">{t.detected ? 'detected' : 'not detected'}</span>
                </li>
              ))}
            </ul>
            <ul className="mt-4 space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
              {signals.analytics.limitations.map((l) => (
                <li key={l}>· {l}</li>
              ))}
            </ul>
          </Panel>
          <Panel className="p-1">
            <ul className="divide-y divide-border">
              {signals.analytics.checks.map((c) => (
                <CheckRow key={c.key} c={c} />
              ))}
            </ul>
          </Panel>
        </div>
      )}
    </DashboardSection>
  );
}

export function SeoIntelligence({ signals }: { signals: SiteSignals | null }) {
  return (
    <DashboardSection
      id="seo"
      icon={<Search className="h-4 w-4" aria-hidden />}
      eyebrow="Search optimization"
      title="SEO fundamentals"
      subtitle="On-page basics that decide how products appear in search and when shared — read from the captured HTML."
    >
      {!signals ? (
        <Unavailable what="The SEO analysis" />
      ) : (
        <Panel className="p-1">
          <ul className="grid divide-y divide-border md:grid-cols-2 md:divide-y-0">
            {signals.seo.map((c) => (
              <CheckRow key={c.key} c={c} />
            ))}
          </ul>
        </Panel>
      )}
    </DashboardSection>
  );
}

export function PerformanceIntelligence({
  items,
  lens,
}: {
  items: IssueItem[];
  lens: Lens | undefined;
}) {
  const speed = items.filter((i) => i.lens === 'performance');
  return (
    <DashboardSection
      id="performance"
      icon={<Gauge className="h-4 w-4" aria-hidden />}
      eyebrow="Performance"
      title="Speed & stability"
      subtitle="Core Web Vitals and page weight from PageSpeed Insights and the captured network. Slow mobile pages lose shoppers before they see the product."
      aside={
        lens?.score != null ? (
          <ScoreDial score={lens.score} size={72} stroke={7} caption="" label="Performance score" />
        ) : undefined
      }
    >
      <Panel className="p-1">
        <ul className="divide-y divide-border">
          {speed.map((i) => {
            const st = i.finding.status;
            const Icon =
              st === 'pass' ? CheckCircle2 : st === 'not_detectable' ? CircleDashed : Zap;
            return (
              <li key={i.finding.id}>
                <a
                  href={`#${issueAnchor(i.finding.checkId)}`}
                  className="flex gap-3 p-3 hover:bg-muted/50"
                >
                  <Icon
                    className={cn(
                      'mt-0.5 h-4 w-4 shrink-0',
                      st === 'pass'
                        ? 'text-success'
                        : st === 'not_detectable'
                          ? 'text-muted-foreground'
                          : 'text-warning-foreground dark:text-warning',
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{i.finding.title}</div>
                    {i.finding.summary ? (
                      <div className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {i.finding.summary}
                      </div>
                    ) : null}
                  </div>
                </a>
              </li>
            );
          })}
          {speed.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">No speed checks in this view.</li>
          ) : null}
        </ul>
      </Panel>
    </DashboardSection>
  );
}
