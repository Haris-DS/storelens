import { AlertTriangle, Lock } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CHECK_CATEGORY_LABELS, type CheckCategory, type FindingView } from '@storelens/shared';
import { Badge, Card, CardContent, CategoryBars, FindingCard, ScoreRing } from '@storelens/ui';
import type { ReportData } from '@/lib/report';
import { EmailGate } from './email-gate';
import { FindingActions } from './finding-actions';
import { ReportToolbar } from './report-toolbar';

interface Props {
  data: ReportData;
  /** Render for print/PDF: everything expanded, no toolbar/gate. */
  print?: boolean;
}

function anchor(category: CheckCategory): string {
  return `cat-${category}`;
}

export function ReportView({ data, print = false }: Props) {
  const { audit, store, categoryScores, counts } = data;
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

      {data.gated ? (
        <>
          <Section
            title={`Your top ${data.findings.length} findings`}
            subtitle="Ranked by impact, effort and confidence."
          >
            {data.findings.map((f) => card(f, true))}
          </Section>
          <EmailGate auditId={audit.id} hiddenCount={data.hiddenCount} />
        </>
      ) : (
        <>
          {data.quickWins.length > 0 ? (
            <Section title="Top quick wins" subtitle="High impact, low effort — start here.">
              {data.quickWins.map((f) => card(f, data.quickWins.length <= 2))}
            </Section>
          ) : null}

          {data.aovOpportunities.length > 0 ? (
            <Section
              title="Biggest average-order-value opportunities"
              subtitle="Each of these nudges shoppers to add one more item."
            >
              {data.aovOpportunities
                .filter((f) => !data.quickWins.some((q) => q.id === f.id))
                .map((f) => card(f))}
              {data.aovOpportunities.every((f) => data.quickWins.some((q) => q.id === f.id)) ? (
                <p className="text-sm text-muted-foreground">
                  Your AOV opportunities are already listed under quick wins above.
                </p>
              ) : null}
            </Section>
          ) : null}

          <Section title="All findings by category" subtitle="Every check we ran, with evidence.">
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
        </>
      )}

      {!print ? (
        <section
          id="get-help"
          className="rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:p-8"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold">Want this done for you?</h2>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                Our team implements the fixes in this report on your theme — no app bloat, no
                guesswork. Tell us a bit about your store and we’ll reply within one business day.
              </p>
            </div>
            <Link
              href={`#lead-form`}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Get this done for you
            </Link>
          </div>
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

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}
