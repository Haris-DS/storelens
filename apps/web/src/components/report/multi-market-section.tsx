'use client';

import {
  CheckCircle2,
  FlaskConical,
  Globe2,
  Rocket,
  Store,
  Target,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { FocusItem, MarketReport, MultiMarketInsights } from '@storelens/analytics';
import { cn } from '@storelens/ui';
import { DashboardSection, Panel } from './dashboard-sections';

const LOCALIZATION_LABEL: Record<MarketReport['localization']['status'], string> = {
  dedicated: 'Dedicated country storefront',
  selector: 'In the country selector only',
  none: 'No storefront for this country',
};

const LOCALIZATION_TONE: Record<MarketReport['localization']['status'], string> = {
  dedicated: 'text-success',
  selector: 'text-warning-foreground dark:text-warning',
  none: 'text-destructive',
};

function Heading({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
      {icon}
      {children}
    </h3>
  );
}

function MarketPanel({ m }: { m: MarketReport }) {
  const seen = m.payments.filter((p) => p.seen).length;
  return (
    <div className="space-y-4">
      <Panel className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              {m.share !== null
                ? `${m.share}% of sales (as you told us)${m.primary ? ' · main market' : ''}`
                : m.primary
                  ? 'Main market'
                  : 'Also selling / testing here'}
            </div>
            <div className="mt-1 text-xl font-semibold tracking-tight">{m.name}</div>
          </div>
          {m.currency ? (
            <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
              Local currency: {m.currency}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{m.summary}</p>
        {m.generic ? (
          <p className="mt-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            General guidance: we don’t have a researched playbook for {m.name} yet, so payment
            expectations and practices below are general international best practice. Storefront and
            currency checks are still specific to {m.name}.
          </p>
        ) : null}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Store className="h-3.5 w-3.5" aria-hidden /> Storefront for {m.name}
            </div>
            <div
              className={cn('mt-1 text-sm font-semibold', LOCALIZATION_TONE[m.localization.status])}
            >
              {LOCALIZATION_LABEL[m.localization.status]}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{m.localization.evidence}</p>
          </div>
          <div className="rounded-xl border border-border p-3">
            <div className="text-xs text-muted-foreground">Payment methods {m.name} expects</div>
            <div className="mt-1 text-sm font-semibold">
              {seen} of {m.payments.length} visible on the store
            </div>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {m.payments.map((p) => (
                <li
                  key={p.key}
                  title={p.why}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs',
                    p.seen
                      ? 'border-success/40 text-foreground'
                      : 'border-destructive/40 text-muted-foreground',
                  )}
                >
                  {p.seen ? (
                    <CheckCircle2 className="h-3 w-3 text-success" aria-hidden />
                  ) : (
                    <XCircle className="h-3 w-3 text-destructive" aria-hidden />
                  )}
                  {p.name}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="p-5">
          <Heading icon={<Wrench className="h-4 w-4 text-primary" aria-hidden />}>
            What to improve for {m.name}
          </Heading>
          {m.improvements.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing market-specific stands out from the storefront.
            </p>
          ) : (
            <ol className="space-y-3">
              {m.improvements.map((a) => (
                <li key={a.title} className="text-sm">
                  <div className="flex items-center gap-2 font-medium">
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                        a.priority === 'high'
                          ? 'bg-destructive/15 text-destructive'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {a.priority}
                    </span>
                    {a.title}
                  </div>
                  <p className="mt-0.5 text-muted-foreground">{a.detail}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground/80">
                    {a.source === 'observed' ? 'Seen on your storefront' : 'From your store audit'}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel className="p-5">
          <Heading icon={<FlaskConical className="h-4 w-4 text-primary" aria-hidden />}>
            A/B tests to run in {m.name}
          </Heading>
          <ul className="space-y-3">
            {m.abTests.map((t) => (
              <li key={t.name} className="rounded-xl border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{t.name}</span>
                  <span className="text-[11px] text-muted-foreground">{t.method}</span>
                </div>
                <p className="mt-1 text-muted-foreground">
                  <span className="font-medium text-foreground">Hypothesis: </span>
                  {t.hypothesis}
                </p>
                <p className="mt-1 text-muted-foreground">
                  <span className="font-medium text-foreground">Change: </span>
                  {t.change}
                </p>
                <p className="mt-1 text-muted-foreground">
                  <span className="font-medium text-foreground">Measure: </span>
                  {t.metric} · {t.audience}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel className="p-5">
        <Heading icon={<Rocket className="h-4 w-4 text-primary" aria-hidden />}>
          How to grow sales in {m.name}
        </Heading>
        <ul className="grid gap-3 sm:grid-cols-2">
          {m.salesPlays.map((t) => (
            <li key={t.title} className="text-sm">
              <div className="font-medium">{t.title}</div>
              <p className="mt-0.5 text-muted-foreground">{t.detail}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] text-muted-foreground">
          Established practices for this market, not measurements of your store.
        </p>
      </Panel>
    </div>
  );
}

function FocusPanel({ items, otherShare }: { items: FocusItem[]; otherShare: number | null }) {
  if (items.length === 0) return null;
  return (
    <Panel className="mb-4 p-5">
      <Heading icon={<Target className="h-4 w-4 text-primary" aria-hidden />}>
        Where to focus first
      </Heading>
      <p className="-mt-1 mb-3 text-xs text-muted-foreground">
        Fixes ranked by how much of your sales they reach, using the country split you gave us
        {otherShare ? ` (${otherShare}% of sales is in other countries)` : ''}.
      </p>
      <ol className="space-y-2.5">
        {items.map((f, i) => (
          <li key={f.title} className="flex gap-3 text-sm">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 font-medium">
                {f.title}
                <span className="text-xs font-normal text-muted-foreground">
                  reaches {f.reach}% of sales · {f.markets.map((m) => m.name).join(', ')}
                </span>
              </div>
              <p className="text-muted-foreground">{f.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/**
 * Markets section for stores that sell or split-test in several countries: one tab per country
 * (main market first), each with its own storefront check, payments, improvements, A/B tests
 * and sales plays. In print every country is shown one after another.
 */
export function MultiMarketSection({
  insights,
  print = false,
}: {
  insights: MultiMarketInsights;
  print?: boolean;
}) {
  const [active, setActive] = useState(insights.markets[0]?.code ?? '');
  const current = insights.markets.find((m) => m.code === active) ?? insights.markets[0];

  return (
    <DashboardSection
      id="markets"
      icon={<Globe2 className="h-4 w-4" aria-hidden />}
      eyebrow="Markets & countries"
      title={`Your store in ${insights.markets.length} countries`}
      subtitle={`A separate view for each country you sell or split-test in. Storefront and payment checks are evidence from your pages, captured from the ${insights.capturedFrom}; offers shown only to visitors in other countries may not be visible to us. Tests are hypotheses to validate, and sales figures per country need your own analytics.`}
    >
      <FocusPanel items={insights.focus} otherShare={insights.otherShare} />
      {print ? (
        <div className="space-y-8">
          {insights.markets.map((m) => (
            <MarketPanel key={m.code} m={m} />
          ))}
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Countries" className="mb-4 flex flex-wrap gap-1.5">
            {insights.markets.map((m) => (
              <button
                key={m.code}
                role="tab"
                type="button"
                aria-selected={m.code === current?.code}
                onClick={() => setActive(m.code)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-sm transition-colors',
                  m.code === current?.code
                    ? 'border-primary bg-primary/10 font-semibold text-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground',
                )}
              >
                {m.name}
                {m.share !== null ? (
                  <span className="ml-1 text-[11px] text-muted-foreground">{m.share}%</span>
                ) : m.primary ? (
                  <span className="ml-1 text-[11px] text-muted-foreground">main</span>
                ) : null}
              </button>
            ))}
          </div>
          {current ? <MarketPanel m={current} /> : null}
        </>
      )}
    </DashboardSection>
  );
}
