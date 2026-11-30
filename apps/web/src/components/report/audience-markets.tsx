import {
  AlertTriangle,
  CheckCircle2,
  Globe2,
  HelpCircle,
  Lightbulb,
  Plane,
  Users,
} from 'lucide-react';
import type { AudienceProfile, Confidence, MarketInsights } from '@storelens/analytics';
import { cn } from '@storelens/ui';
import { DashboardSection, Panel } from './dashboard-sections';

const CONF_LEVEL: Record<Confidence, number> = { low: 1, medium: 2, high: 3 };
const CONF_LABEL: Record<Confidence, string> = {
  low: 'Low confidence',
  medium: 'Medium confidence',
  high: 'High confidence',
};

/** Three-bar confidence meter with a text label (never colour alone). */
function ConfidenceMeter({ level }: { level: Confidence }) {
  const n = CONF_LEVEL[level];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn('w-1 rounded-sm', i <= n ? 'bg-primary' : 'bg-muted')}
            style={{ height: 4 + i * 3 }}
          />
        ))}
      </span>
      {CONF_LABEL[level]}
    </span>
  );
}

/**
 * Audience & demographics: who the store most likely sells to, how sure we are, the evidence,
 * and the concrete changes that serve that audience. Hypotheses only — never visitor stats.
 */
export function DemographicsSection({ profile }: { profile: AudienceProfile | null }) {
  return (
    <DashboardSection
      id="audience"
      icon={<Users className="h-4 w-4" aria-hidden />}
      eyebrow="Audience & demographics"
      title="Who this store sells to — and how to convert them"
      subtitle="Evidence-based hypotheses from what the store shows (prices, products, copy, language, apps), each with its confidence and the changes that serve that audience. Real visitor demographics need analytics."
    >
      {!profile ? (
        <Panel className="p-5 text-sm text-muted-foreground">
          Audience signals are not available for this audit (page captures were not stored or have
          expired). Re-run the audit to generate them.
        </Panel>
      ) : (
        <div className="space-y-4">
          {profile.summary ? (
            <Panel className="relative overflow-hidden p-5">
              <div
                className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full blur-3xl"
                style={{ background: 'var(--glow)' }}
                aria-hidden
              />
              <div className="relative text-[11px] font-medium uppercase tracking-[0.14em] text-primary">
                Working hypothesis
              </div>
              <p className="relative mt-1 text-[15px] leading-relaxed">
                {profile.summary
                  .replace(/^Likely core customer: /, '')
                  .replace(/^./, (c) => c.toUpperCase())}
              </p>
            </Panel>
          ) : null}

          {profile.hypotheses.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {profile.hypotheses.map((h) => (
                <Panel key={h.key} as="article" className="flex flex-col p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      {h.dimension}
                    </span>
                    <ConfidenceMeter level={h.confidence} />
                  </div>
                  <p className="mt-2 text-sm font-medium leading-relaxed">{h.statement}</p>
                  {h.actions?.length ? (
                    <div className="mt-3 rounded-xl border border-border bg-surface-2 p-3">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                        <Lightbulb className="h-3.5 w-3.5 text-primary" aria-hidden /> What to do
                      </div>
                      <ul className="space-y-1.5 text-[13px] text-muted-foreground">
                        {h.actions.map((a) => (
                          <li key={a} className="flex gap-2">
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                              aria-hidden
                            />
                            <span>{a}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <details className="mt-3 text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none">
                      Evidence ({h.evidence.length})
                    </summary>
                    <ul className="mt-1.5 space-y-0.5">
                      {h.evidence.map((e) => (
                        <li key={e} className="[overflow-wrap:anywhere]">
                          · {e}
                        </li>
                      ))}
                    </ul>
                  </details>
                </Panel>
              ))}
            </div>
          ) : (
            <Panel className="p-5 text-sm text-muted-foreground">
              The captured pages did not contain enough evidence to form audience hypotheses.
            </Panel>
          )}

          <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
            <Panel className="p-5">
              <h3 className="text-sm font-semibold">Observed on the store</h3>
              {profile.observed.length ? (
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {profile.observed.map((o) => (
                    <div key={o.label}>
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        {o.label}
                      </dt>
                      <dd className="mt-0.5 text-sm [overflow-wrap:anywhere]">{o.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  No storefront facts could be read.
                </p>
              )}
            </Panel>
            <Panel className="p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <HelpCircle className="h-4 w-4 text-muted-foreground" aria-hidden /> Needs analytics
                to confirm
              </h3>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {profile.unknowns.map((u) => (
                  <li key={u}>· {u}</li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </DashboardSection>
  );
}

/**
 * Markets & countries: the store's primary market, the payment methods shoppers there expect
 * (and whether the store visibly offers them), and that market's conversion practices.
 */
export function MarketsSection({ markets }: { markets: MarketInsights | null }) {
  const m = markets?.market ?? null;
  return (
    <DashboardSection
      id="markets"
      icon={<Globe2 className="h-4 w-4" aria-hidden />}
      eyebrow="Markets & countries"
      title={m ? `Converting shoppers in ${m.name}` : 'Converting shoppers by country'}
      subtitle="Shoppers in different countries pay, trust and expect delivery differently. Payment checks are evidence from the store’s pages; the practices are established market norms, not measurements of this store."
    >
      {!markets ? (
        <Panel className="p-5 text-sm text-muted-foreground">
          Market signals are not available for this audit. Re-run the audit to generate them.
        </Panel>
      ) : !m ? (
        <Panel className="p-5 text-sm text-muted-foreground">
          We could not determine the store’s primary market from its storefront country, language or
          currency (prices in euros alone do not identify a country).
          {markets.detectedPayments.length ? (
            <> Payment methods visible on the store: {markets.detectedPayments.join(', ')}.</>
          ) : null}
        </Panel>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[1fr_1.35fr]">
            <Panel className="p-5">
              <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                Primary market
              </div>
              <div className="mt-1 text-xl font-semibold tracking-tight">{m.name}</div>
              <p className="mt-1 text-sm text-muted-foreground">{m.summary}</p>
              {markets.basis ? (
                <p className="mt-3 text-xs text-muted-foreground">Evidence: {markets.basis}.</p>
              ) : null}

              <h3 className="mt-5 text-sm font-semibold">Payment methods shoppers here expect</h3>
              <ul className="mt-2 space-y-2">
                {markets.payments.map((p) => (
                  <li
                    key={p.key}
                    className={cn(
                      'rounded-xl border p-3 text-sm',
                      p.seen
                        ? 'border-success/30 bg-success/10'
                        : 'border-warning/40 bg-warning/10',
                    )}
                  >
                    <div className="flex items-center gap-2 font-medium">
                      {p.seen ? (
                        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
                      ) : (
                        <AlertTriangle
                          className="h-4 w-4 text-warning-foreground dark:text-warning"
                          aria-hidden
                        />
                      )}
                      {p.name}
                      <span className="ml-auto text-[11px] font-normal text-muted-foreground">
                        {p.seen ? 'Shown on the store' : 'Not seen on the store'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{p.why}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-muted-foreground">
                “Not seen” means no icon, script or mention on the captured pages — it may still
                appear at checkout. Check it there before adding anything.
              </p>
            </Panel>

            <Panel className="p-5">
              <h3 className="text-sm font-semibold">How to convert shoppers in {m.name}</h3>
              <ol className="mt-3 space-y-3">
                {m.tactics.map((t, i) => (
                  <li key={t.title} className="flex gap-3">
                    <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold tabular-nums text-primary">
                      {i + 1}
                    </span>
                    <div>
                      <div className="text-sm font-medium">{t.title}</div>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{t.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-4 border-t border-border pt-3 text-[11px] text-muted-foreground">
                Market best practice — validate the impact with your own analytics or an A/B test.
              </p>
            </Panel>
          </div>

          {markets.crossBorder.likely ? (
            <Panel className="p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Plane className="h-4 w-4 text-primary" aria-hidden /> Selling across borders
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Evidence: {markets.crossBorder.evidence.join('; ')}.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {markets.crossBorder.tactics.map((t) => (
                  <div key={t.title} className="rounded-xl border border-border bg-surface-2 p-3">
                    <div className="text-sm font-medium">{t.title}</div>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">{t.detail}</p>
                  </div>
                ))}
              </div>
            </Panel>
          ) : null}
        </div>
      )}
    </DashboardSection>
  );
}
