'use client';

import * as Collapsible from '@radix-ui/react-collapsible';
import { ChevronDown, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  findingTone,
  formatMoneyRange,
  formatPercent,
  type Evidence,
  type FindingView,
  type RevenueEstimate,
} from '@storelens/shared';
import { cn } from './cn';
import { Badge, type Tone } from './primitives';

const STATUS_LABEL: Record<FindingView['status'], string> = {
  pass: 'Looks good',
  fail: 'Needs fixing',
  warning: 'Could be better',
  not_detectable: 'Not detectable',
};

const STATUS_TONE: Record<FindingView['status'], Tone> = {
  pass: 'good',
  fail: 'bad',
  warning: 'warn',
  not_detectable: 'neutral',
};

export function StatusBadge({ status }: { status: FindingView['status'] }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

export function EffortImpact({ impact, effort }: { impact: number; effort: number }) {
  const dots = (n: number, label: string) => (
    <span
      className="inline-flex items-center gap-1 text-xs text-muted-foreground"
      title={`${label} ${n} of 5`}
    >
      {label}
      <span aria-hidden="true" className="inline-flex gap-0.5">
        {Array.from({ length: 5 }, (_, i) => (
          <span
            key={i}
            className={cn('h-1.5 w-1.5 rounded-full', i < n ? 'bg-foreground/70' : 'bg-muted')}
          />
        ))}
      </span>
    </span>
  );
  return (
    <span className="inline-flex flex-wrap gap-3">
      {dots(impact, 'Impact')}
      {dots(effort, 'Effort')}
    </span>
  );
}

export function EvidenceImage({ evidence, className }: { evidence: Evidence; className?: string }) {
  if (!evidence.screenshotUrl) return null;
  return (
    <figure
      className={cn('overflow-hidden rounded-lg border border-border bg-muted/40', className)}
    >
      {/* Plain img: evidence crops have arbitrary sizes and live in our own storage, so next/image adds nothing here. */}
      <img
        src={evidence.screenshotUrl}
        alt={evidence.note}
        loading="lazy"
        className="block max-h-72 w-full object-contain object-top"
      />
      <figcaption className="px-3 py-2 text-xs text-muted-foreground">
        {evidence.device ? (
          <span className="mr-1.5 font-medium uppercase">{evidence.device}</span>
        ) : null}
        {evidence.pageType.replace('_', ' ')} page
      </figcaption>
    </figure>
  );
}

export function EvidenceList({ evidence }: { evidence: Evidence[] }) {
  const withImages = evidence.filter((e) => e.screenshotUrl);
  const notes = evidence.filter((e) => !e.screenshotUrl);
  return (
    <div className="space-y-3">
      {withImages.length > 0 ? (
        <div className={cn('grid gap-3', withImages.length > 1 ? 'sm:grid-cols-2' : '')}>
          {withImages.slice(0, 4).map((e, i) => (
            <div key={i}>
              <EvidenceImage evidence={e} />
              <p className="mt-1.5 text-sm text-muted-foreground">{e.note}</p>
            </div>
          ))}
        </div>
      ) : null}
      {notes.length > 0 ? (
        <ul className="space-y-1.5 text-sm text-muted-foreground">
          {notes.map((e, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden="true">•</span>
              {/* Evidence often quotes long URLs/console messages: let them wrap anywhere. */}
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {e.note}
                {e.metric ? (
                  <span className="ml-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                    {e.metric.name}: {e.metric.value}
                    {e.metric.unit ?? ''}
                    {e.metric.threshold !== undefined
                      ? ` (target ${e.metric.comparator ?? '<'} ${e.metric.threshold}${e.metric.unit ?? ''})`
                      : ''}
                  </span>
                ) : null}
                {e.text && !e.metric ? <span className="ml-1 italic">“{e.text}”</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function FixSteps({ guide }: { guide: FindingView['fixGuide'] }) {
  return (
    <div className="space-y-4 text-sm">
      <p>
        <span className="font-medium">What to change: </span>
        {guide.what}
      </p>
      <p className="text-muted-foreground">
        <span className="font-medium text-foreground">Why: </span>
        {guide.why}
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        {guide.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Free / no-app option
          </div>
          <p className="mt-1">{guide.freeOption}</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            App option
          </div>
          <p className="mt-1">{guide.appOption}</p>
        </div>
      </div>
      <p className="text-muted-foreground">
        <span className="font-medium text-foreground">How to measure success: </span>
        {guide.measure}
      </p>
    </div>
  );
}

/**
 * Phase 2 (B1): estimated monthly revenue range with the full derivation one click away. The
 * estimate exists only when the merchant entered store metrics and the check has a sourced
 * uplift range, so the component never has to invent a fallback.
 */
export function RevenueEstimateBadge({
  estimate,
  print = false,
}: {
  estimate: RevenueEstimate;
  print?: boolean;
}) {
  const range = formatMoneyRange(estimate.lowMonthly, estimate.highMonthly, estimate.currency);
  const metric = estimate.metric === 'aov' ? 'average order value' : 'conversion rate';
  const derivation = (
    <div className="space-y-2 text-xs text-muted-foreground">
      <p>
        <span className="font-medium text-foreground">How we estimate this:</span> baseline revenue
        × a {formatPercent(estimate.uplift.low)}–{formatPercent(estimate.uplift.high)} relative lift
        in {metric}.
      </p>
      <ul className="list-disc space-y-1 pl-4">
        {estimate.assumptions.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
      <p>
        Source:{' '}
        <a
          href={estimate.source.url}
          target="_blank"
          rel="noreferrer noopener"
          className="underline underline-offset-2"
        >
          {estimate.source.note}
        </a>
      </p>
    </div>
  );
  if (print) {
    return (
      <div className="rounded-lg border border-border p-3" data-testid="revenue-estimate">
        <div className="text-sm font-semibold">≈ {range} / month</div>
        <div className="mt-2">{derivation}</div>
      </div>
    );
  }
  return (
    <details className="group rounded-lg border border-border" data-testid="revenue-estimate">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-sm">
        <span>
          <span className="font-semibold">≈ {range}</span>{' '}
          <span className="text-muted-foreground">/ month, estimated</span>
        </span>
        <span className="text-xs text-muted-foreground underline-offset-2 group-open:hidden">
          how?
        </span>
      </summary>
      <div className="border-t border-border px-3 py-3">{derivation}</div>
    </details>
  );
}

const toneBorder: Record<string, string> = {
  good: 'border-l-success',
  warn: 'border-l-warning',
  bad: 'border-l-destructive',
  neutral: 'border-l-border',
};

export interface FindingCardProps {
  finding: FindingView;
  /** Slot for merchant checklist controls (todo/in progress/done/ignored). */
  actions?: ReactNode;
  defaultOpen?: boolean;
  /** Print layout: everything expanded, no interactivity. */
  print?: boolean;
  id?: string;
  /**
   * When set, the step-by-step fix is hidden: the card shows what to change (one line) and this
   * call to action instead (e.g. "Get this fixed by our CRO developer").
   */
  fixCta?: ReactNode;
  /**
   * Sales framing: label the card as what we saw / why it costs sales, and add the expected
   * impact (published benchmark, never a promise) and how the change will be proven.
   */
  salesCase?: { proveIt: { metric: string; guardrail: string } | null };
}

function SalesCase({
  finding,
  proveIt,
}: {
  finding: FindingView;
  proveIt: { metric: string; guardrail: string } | null;
}) {
  const u = finding.uplift;
  const metric = u?.metric === 'aov' ? 'average order value' : 'conversion rate';
  return (
    <section className="mt-4 grid gap-3 text-sm sm:grid-cols-2" aria-label="Sales case">
      <div className="rounded-lg border border-border p-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Expected impact
        </h4>
        {u ? (
          <>
            <p className="mt-1">
              Stores that made this change saw{' '}
              <span className="font-semibold">
                +{formatPercent(u.low)}–{formatPercent(u.high)}
              </span>{' '}
              relative lift in {metric}.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Published benchmark, not a promise:{' '}
              <a
                href={u.source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="underline underline-offset-2"
              >
                {u.source.note}
              </a>
            </p>
          </>
        ) : (
          <p className="mt-1 text-muted-foreground">
            No published benchmark for this fix — we measure the effect on your own store.
          </p>
        )}
      </div>
      <div className="rounded-lg border border-border p-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          How we’ll prove it
        </h4>
        {proveIt ? (
          <p className="mt-1">
            A/B test it: half your visitors see the change.{' '}
            <span className="font-medium">Win metric:</span> {proveIt.metric.toLowerCase()};{' '}
            <span className="font-medium">must not drop:</span> {proveIt.guardrail.toLowerCase()}.
          </p>
        ) : (
          <p className="mt-1">Fix it, then compare 14 days before vs after.</p>
        )}
        {finding.fixGuide.measure ? (
          <p className="mt-1 text-xs text-muted-foreground">{finding.fixGuide.measure}</p>
        ) : null}
      </div>
    </section>
  );
}

/** PRD §9: severity colour, title, one-line "why it matters", evidence, fix expander, status buttons. */
export function FindingCard({
  finding,
  actions,
  defaultOpen = false,
  print = false,
  id,
  fixCta,
  salesCase,
}: FindingCardProps) {
  const [open, setOpen] = useState(defaultOpen || print);
  const tone = findingTone(finding.status, finding.impact);
  const title = finding.personalizedTitle ?? finding.title;
  const why = finding.personalizedWhy ?? finding.whyItMatters;
  const actionable = finding.status === 'fail' || finding.status === 'warning';

  return (
    <article
      id={id}
      className={cn(
        // Links to a card stop below the sticky header (and the menu strip on small screens).
        'scroll-mt-40 lg:scroll-mt-32',
        'rounded-xl border border-border border-l-4 bg-card p-4 shadow-sm sm:p-5',
        toneBorder[tone],
        finding.progress === 'done' && 'opacity-70',
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={finding.status} />
            {finding.isAov ? <Badge tone="info">AOV</Badge> : null}
            {finding.personalizedTitle ? (
              <span
                className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                title="Headline personalized for your store"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" /> personalized
              </span>
            ) : null}
          </div>
          <h3 className="mt-2 text-base font-semibold leading-snug">{title}</h3>
          {salesCase && actionable ? (
            <>
              {finding.summary ? (
                <p className="mt-1.5 text-sm">
                  <span className="font-medium">What we saw: </span>
                  {finding.summary}
                </p>
              ) : null}
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Why it costs sales: </span>
                {why}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted-foreground">{why}</p>
              {finding.summary ? <p className="mt-1.5 text-sm">{finding.summary}</p> : null}
            </>
          )}
        </div>
        {actionable ? (
          <div className="shrink-0">
            <EffortImpact impact={finding.impact} effort={finding.effort} />
          </div>
        ) : null}
      </header>

      {finding.revenue ? (
        <div className="mt-3">
          <RevenueEstimateBadge estimate={finding.revenue} print={print} />
        </div>
      ) : null}

      {salesCase && actionable ? <SalesCase finding={finding} proveIt={salesCase.proveIt} /> : null}

      {finding.evidence.length > 0 ? (
        <section className="mt-4" aria-label="Evidence">
          <EvidenceList evidence={finding.evidence} />
        </section>
      ) : null}

      {actionable && fixCta ? (
        <section
          className="mt-4 flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between"
          aria-label="Get this fixed"
        >
          <p className="text-sm">
            <span className="font-medium">What we’ll change: </span>
            {finding.fixGuide.what}
          </p>
          <div className="shrink-0">{fixCta}</div>
        </section>
      ) : actionable ? (
        print ? (
          <section className="mt-4 rounded-lg bg-muted/40 p-4" aria-label="How to fix">
            <h4 className="mb-3 text-sm font-semibold">How to fix it</h4>
            <FixSteps guide={finding.fixGuide} />
          </section>
        ) : (
          <Collapsible.Root open={open} onOpenChange={setOpen} className="mt-4">
            <Collapsible.Trigger className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted">
              <ChevronDown
                className={cn('h-4 w-4 transition-transform', open && 'rotate-180')}
                aria-hidden="true"
              />
              {open ? 'Hide the fix' : 'Show me how to fix it'}
            </Collapsible.Trigger>
            <Collapsible.Content className="mt-3 rounded-lg bg-muted/40 p-4">
              <FixSteps guide={finding.fixGuide} />
            </Collapsible.Content>
          </Collapsible.Root>
        )
      ) : null}

      {actions ? (
        <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {actions}
        </footer>
      ) : null}
    </article>
  );
}
