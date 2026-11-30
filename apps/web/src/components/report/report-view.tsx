import { AlertTriangle, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  CHECK_CATEGORY_LABELS,
  formatMoneyRange,
  type CheckCategory,
  type FindingView,
} from '@storelens/shared';
import { Badge, Card, CardContent, CategoryBars, FindingCard, ScoreRing } from '@storelens/ui';
import type { AudienceProfile } from '@storelens/analytics';
import type { ReportData } from '@/lib/report';
import { buildCroStrategy } from '@/lib/strategy';
import { EmailGate } from './email-gate';
import { FindingActions } from './finding-actions';
import { LeadForm } from './lead-form';
import { ReportToolbar } from './report-toolbar';
import { StoreMetricsForm } from './store-metrics-form';
import {
  AudienceSection,
  ExecutiveSummary,
  LockedStrategy,
  MeasurementSection,
  PrioritiesSection,
  ReportNav,
  RoadmapSection,
  TestsSection,
} from './strategy-sections';

interface Props {
  data: ReportData;
  /** Evidence-based audience hypotheses (null when captures are unavailable). */
  audience?: AudienceProfile | null;
  /** Render for print/PDF: everything expanded, no toolbar/gate. */
  print?: boolean;
}

function anchor(category: CheckCategory): string {
  return `cat-${category}`;
}

export function ReportView({ data, audience = null, print = false }: Props) {
  const { audit, store, categoryScores, counts } = data;
  const strategy = buildCroStrategy({
    findings: data.findings,
    overallScore: audit.overallScore,
    counts,
    isLimited: audit.isLimited,
    gated: data.gated,
  });
  const navItems = [
    { id: 'summary', label: 'Summary' },
    { id: 'audience', label: 'Audience' },
    ...(data.gated
      ? [{ id: 'findings', label: 'Top findings' }]
      : [
          { id: 'priorities', label: 'Priorities' },
          { id: 'roadmap', label: '14-day roadmap' },
          { id: 'tests', label: 'A/B tests' },
          { id: 'findings', label: 'All findings' },
          { id: 'measurement', label: 'Measurement' },
        ]),
  ];
  const canTrack = !print && (data.viewer === 'owner' || data.viewer === 'admin');
  const date = (audit.finishedAt ?? audit.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const card = (f: FindingView, defaultOpen = false) => (
    <FindingCard
      key={f.id}
      id={`f-${f.checkId.replace('.', '-')}`}
      finding={f}
      defaultOpen={defaultOpen}
      print={print}
      actions={canTrack ? <FindingActions findingId={f.id} state={f.progress} /> : undefined}
    />
  );

  return (
    <div className="space-y-10" data-report-ready="true">
      <header>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Conversion audit · {date}</span>
          {store.platform === 'shopify' ? (
            <Badge tone="info">Shopify</Badge>
          ) : (
            <Badge tone="neutral">{store.platform}</Badge>
          )}
          {store.themeName ? <Badge tone="neutral">Theme: {store.themeName}</Badge> : null}
        </div>
        <h1 className="mt-2 break-all text-3xl font-semibold tracking-tight sm:text-4xl">
          {store.domain}
        </h1>
        {audit.isLimited ? (
          <div className="mt-4 flex gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground"
              aria-hidden="true"
            />
            <p>
              <span className="font-semibold">Limited audit.</span> This store does not run on
              Shopify, so only platform-agnostic checks were run and fix steps reference Shopify
              settings you may not have.
            </p>
          </div>
        ) : null}
        {!print ? <ReportToolbar data={data} /> : null}
      </header>

      {!print ? <ReportNav items={navItems} /> : null}

      <ExecutiveSummary strategy={strategy} score={audit.overallScore} gated={data.gated} />

      <section aria-labelledby="scores" className="grid gap-6 lg:grid-cols-[auto_1fr]">
        <h2 id="scores" className="sr-only">
          Scores
        </h2>
        <Card className="flex items-center justify-center p-6">
          <ScoreRing score={audit.overallScore} />
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>
                <strong className="text-foreground">{counts.fail + counts.warning}</strong> to
                improve
              </span>
              <span>
                <strong className="text-foreground">{counts.pass}</strong> looking good
              </span>
              {counts.notDetectable ? (
                <span>
                  <strong className="text-foreground">{counts.notDetectable}</strong> not detectable
                </span>
              ) : null}
            </div>
            {categoryScores ? (
              <CategoryBars
                scores={categoryScores}
                hrefFor={print ? undefined : (c) => `#${anchor(c)}`}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Scores are not available for this audit.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <AudienceSection profile={audience} />

      {data.gated ? (
        <>
          <LockedStrategy />
          <Section
            id="findings"
            title={`Your top ${data.findings.length} findings`}
            subtitle="Ranked by impact, effort and confidence."
          >
            {data.findings.map((f) => card(f, true))}
          </Section>
          <EmailGate auditId={audit.id} hiddenCount={data.hiddenCount} />
        </>
      ) : (
        <>
          <RevenueSection data={data} print={print} canEdit={canTrack} />

          <PrioritiesSection strategy={strategy} />
          <RoadmapSection strategy={strategy} />
          <TestsSection strategy={strategy} />

          <Section
            id="findings"
            eyebrow="06 · Detailed findings"
            title="All findings by category"
            subtitle="Every check we ran, with the evidence and step-by-step fixes."
          >
            <div className="space-y-8">
              {data.byCategory.map(({ category, findings }) => {
                const actionable = findings.filter(
                  (f) => f.status === 'fail' || f.status === 'warning',
                );
                const passes = findings.filter((f) => f.status === 'pass');
                const nd = findings.filter((f) => f.status === 'not_detectable');
                return (
                  <div key={category} id={anchor(category)} className="scroll-mt-20">
                    <h3 className="mb-3 flex items-center gap-3 text-lg font-semibold">
                      {CHECK_CATEGORY_LABELS[category]}
                      {categoryScores ? (
                        <span className="text-sm font-normal tabular-nums text-muted-foreground">
                          {categoryScores[category].score ?? '—'}/100
                        </span>
                      ) : null}
                    </h3>
                    <div className="space-y-3">
                      {actionable.map((f) => card(f))}
                      {passes.length > 0 ? (
                        <details className="rounded-lg border border-border bg-card" open={print}>
                          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                            {passes.length} check{passes.length === 1 ? '' : 's'} looking good
                          </summary>
                          <div className="space-y-3 px-4 pb-4">{passes.map((f) => card(f))}</div>
                        </details>
                      ) : null}
                      {nd.length > 0 ? (
                        <details
                          className="rounded-lg border border-dashed border-border"
                          open={print}
                        >
                          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-muted-foreground">
                            {nd.length} check{nd.length === 1 ? '' : 's'} we could not verify
                          </summary>
                          <ul className="space-y-2 px-4 pb-4 text-sm text-muted-foreground">
                            {nd.map((f) => (
                              <li key={f.id}>
                                <span className="font-medium text-foreground">{f.title}:</span>{' '}
                                {f.summary ??
                                  'Not enough information was available to judge this check.'}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>

          <MeasurementSection strategy={strategy} />
        </>
      )}

      {!print ? (
        <section
          id="get-help"
          className="rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:p-8"
        >
          <div className="mb-6">
            <h2 className="text-xl font-semibold">Want this done for you?</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Our team implements the fixes in this report on your theme — no app bloat, no
              guesswork. Tell us a bit about your store and we’ll reply within one business day.
            </p>
          </div>
          <LeadForm auditId={audit.id} />
        </section>
      ) : null}

      {data.gated && !print ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" /> The full report, PDF export and
          progress checklist unlock with your email above.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Phase 2 (B1): "Where the money is". With store metrics: total addressable range, the top
 * findings by estimated value and the metrics form to adjust inputs. Without metrics: the form
 * only — no numbers are shown until the merchant provides them.
 */
function RevenueSection({
  data,
  print,
  canEdit,
}: {
  data: ReportData;
  print: boolean;
  canEdit: boolean;
}) {
  const { metrics, revenue, store } = data;
  if (!metrics || !revenue) {
    if (!canEdit) return null;
    return (
      <Section
        title="What are these problems costing you?"
        subtitle="Add three numbers from Shopify Analytics and every finding gets an estimated monthly revenue range, with the study it is based on."
      >
        <Card>
          <CardContent className="p-5">
            <StoreMetricsForm storeId={store.id} initial={null} />
          </CardContent>
        </Card>
      </Section>
    );
  }
  const total = formatMoneyRange(
    revenue.total.lowMonthly,
    revenue.total.highMonthly,
    revenue.currency,
  );
  return (
    <Section
      title="Where the money is"
      subtitle={`Estimated monthly revenue at stake across ${revenue.estimatedCount} finding${revenue.estimatedCount === 1 ? '' : 's'} with a published uplift range${revenue.unestimatedCount ? ` (${revenue.unestimatedCount} more have no estimate yet)` : ''}.`}
    >
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total addressable, per month
              </div>
              <div className="mt-1 text-3xl font-semibold tabular-nums" data-testid="revenue-total">
                ≈ {total}
              </div>
              <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                A ceiling, not a forecast: fixes overlap and the ranges come from published studies,
                not from your store. Baseline {metrics.monthlySessions.toLocaleString('en-US')}{' '}
                sessions × {(metrics.conversionRate * 100).toFixed(2)}% × {metrics.currency}{' '}
                {metrics.aov}.
              </p>
            </div>
            {canEdit && !print ? (
              <details className="w-full">
                <summary className="cursor-pointer text-sm font-medium underline underline-offset-2">
                  Edit your numbers
                </summary>
                <div className="mt-3">
                  <StoreMetricsForm
                    storeId={store.id}
                    initial={{
                      monthlySessions: metrics.monthlySessions,
                      conversionRate: metrics.conversionRate,
                      aov: metrics.aov,
                      currency: metrics.currency,
                    }}
                  />
                </div>
              </details>
            ) : null}
          </div>
        </CardContent>
      </Card>
      {revenue.top.length > 0 ? (
        <ol className="space-y-2">
          {revenue.top.map((f, i) => (
            <li key={f.id}>
              <a
                href={`#f-${f.checkId.replace('.', '-')}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm hover:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="w-5 shrink-0 text-muted-foreground tabular-nums">{i + 1}.</span>
                  <span className="truncate font-medium">{f.personalizedTitle ?? f.title}</span>
                </span>
                <span className="shrink-0 tabular-nums">
                  ≈{' '}
                  {f.revenue
                    ? formatMoneyRange(
                        f.revenue.lowMonthly,
                        f.revenue.highMonthly,
                        f.revenue.currency,
                      )
                    : '—'}
                </span>
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          None of the open findings has a published uplift range yet, so no revenue estimate is
          shown.
        </p>
      )}
    </Section>
  );
}

function Section({
  id,
  eyebrow,
  title,
  subtitle,
  children,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      {eyebrow ? (
        <div className="text-xs font-semibold uppercase tracking-widest text-primary">
          {eyebrow}
        </div>
      ) : null}
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}
