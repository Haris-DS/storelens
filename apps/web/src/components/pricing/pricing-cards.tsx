'use client';

import Link from 'next/link';
import { ArrowRight, Check, Crown, Gem, Loader2, Minus, Rocket, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { FEATURE_LABELS, type PlanFeatures, type PlanLimits } from '@storelens/shared';
import { cn, TableScroller } from '@storelens/ui';

export interface PricingPlan {
  id: string;
  name: string;
  tagline: string;
  description: string;
  monthly: string | null;
  yearly: string | null;
  /** Yearly saving vs 12× monthly, as a whole percent (null when not computable). */
  yearlySavingPct: number | null;
  highlights: string[];
  highlighted: boolean;
  limits: PlanLimits;
  features: PlanFeatures;
  /** Can be bought online (Stripe configured + price published) for each interval. */
  buyable: { month: boolean; year: boolean };
}

type Viewer =
  | { signedIn: false }
  | { signedIn: true; currentPlanId: string | null; pendingPlanId: string | null };

const PLAN_ICON = { basic: Rocket, premium: Gem, ultra: Crown } as const;

const limitText = (n: number | null, unit: string) => (n == null ? 'Unlimited' : `${n} ${unit}`);
const historyText = (d: number | null) =>
  d == null
    ? 'Unlimited'
    : d >= 365
      ? `${Math.round(d / 365)} year${d >= 730 ? 's' : ''}`
      : `${d} days`;

/**
 * Three plan cards with a monthly/yearly toggle, plus a comparison table. Prices, limits and
 * features all come from the admin-managed plans; an unset price reads "Pricing coming soon".
 * Signed-in users request a plan (an admin activates it until online payments exist); visitors
 * are sent to sign-up.
 */
export function PricingCards({ plans, viewer }: { plans: PricingPlan[]; viewer: Viewer }) {
  const [interval, setInterval] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState<string | null>(null);
  const [requested, setRequested] = useState<string | null>(
    viewer.signedIn ? viewer.pendingPlanId : null,
  );
  const [error, setError] = useState<string | null>(null);
  const anyYearly = plans.some((p) => p.yearly);
  const bestSaving = Math.max(0, ...plans.map((p) => p.yearlySavingPct ?? 0));

  async function request(planId: string, buyable: boolean) {
    setBusy(planId);
    setError(null);
    // Online checkout when available; otherwise a request an admin activates.
    const res = await fetch(buyable ? '/api/billing/checkout' : '/api/account/plan-request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId, interval }),
    });
    const d = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: { message?: string };
    };
    if (res.ok && d.url) {
      window.location.assign(d.url);
      return;
    }
    setBusy(null);
    if (res.ok) setRequested(planId);
    else setError(d.error?.message ?? 'Could not complete the request.');
  }
  const anyBuyable = plans.some((p) => p.buyable.month || p.buyable.year);

  return (
    <div>
      <div className="flex flex-col items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Billing period"
          className="glass inline-flex rounded-full p-1 text-sm"
        >
          {(['month', 'year'] as const).map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={interval === i}
              onClick={() => setInterval(i)}
              className={cn(
                'rounded-full px-5 py-2 font-medium transition-colors',
                interval === i ? 'btn-glow' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {i === 'month' ? 'Monthly' : 'Yearly'}
              {i === 'year' && bestSaving > 0 ? (
                <span className="ml-1.5 rounded-full bg-gold/20 px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                  −{bestSaving}%
                </span>
              ) : null}
            </button>
          ))}
        </div>
        {interval === 'year' && !anyYearly ? (
          <p className="text-xs text-muted-foreground">Yearly pricing will be announced soon.</p>
        ) : null}
      </div>

      <div className="mt-12 grid items-stretch gap-6 lg:grid-cols-3">
        {plans.map((p) => {
          const price = interval === 'month' ? p.monthly : p.yearly;
          const isCurrent = viewer.signedIn && viewer.currentPlanId === p.id;
          const isRequested = requested === p.id;
          const Icon = PLAN_ICON[p.id as keyof typeof PLAN_ICON] ?? Sparkles;
          return (
            <article
              key={p.id}
              className={cn(
                'glass relative flex flex-col overflow-hidden rounded-[28px] transition-transform duration-300 hover:-translate-y-1',
                p.highlighted && 'rim lg:-mt-4 lg:mb-[-1rem] lg:pb-4',
              )}
            >
              {p.highlighted ? (
                <div
                  className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[120%] -translate-x-1/2 rounded-full bg-primary/30 blur-3xl"
                  aria-hidden
                />
              ) : null}
              <header className="relative flex items-center gap-3 border-b border-border/70 px-7 pb-5 pt-7">
                <span
                  className={cn(
                    'inline-flex h-12 w-12 items-center justify-center rounded-2xl',
                    p.highlighted
                      ? 'bg-primary text-primary-foreground shadow-[0_10px_30px_-10px_var(--beam)]'
                      : 'bg-primary/15 text-primary',
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <h3 className="font-heading text-3xl leading-none">{p.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>
                </div>
                {p.highlighted ? (
                  <span className="ml-auto inline-flex items-center gap-1 self-start rounded-full bg-gold px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-background">
                    <Sparkles className="h-3 w-3" aria-hidden /> Popular
                  </span>
                ) : null}
              </header>

              <div className="relative flex flex-1 flex-col px-7 pb-7 pt-6">
                <div className="min-h-[72px]">
                  {price ? (
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-heading text-6xl leading-none tabular-nums">
                        {price}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        /{interval === 'month' ? 'month' : 'year'}
                      </span>
                    </div>
                  ) : (
                    <div>
                      <div className="font-heading text-4xl leading-none">
                        <span className="text-glow">Coming soon</span>
                      </div>
                      <div className="mt-1.5 text-xs text-muted-foreground">
                        Request access and we’ll confirm the price with you.
                      </div>
                    </div>
                  )}
                  {interval === 'year' && price && p.yearlySavingPct ? (
                    <div className="mt-1.5 text-xs font-medium text-gold">
                      Save {p.yearlySavingPct}% vs monthly
                    </div>
                  ) : null}
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{p.description}</p>

                <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                  {[
                    [
                      p.limits.auditsPerMonth == null ? '∞' : String(p.limits.auditsPerMonth),
                      'audits / mo',
                    ],
                    [
                      p.limits.storesPerMonth == null ? '∞' : String(p.limits.storesPerMonth),
                      'stores',
                    ],
                    [
                      p.limits.historyDays == null
                        ? '∞'
                        : p.limits.historyDays >= 365
                          ? `${Math.round(p.limits.historyDays / 365)}y`
                          : `${p.limits.historyDays}d`,
                      'history',
                    ],
                  ].map(([v, l]) => (
                    <div
                      key={l}
                      className="rounded-2xl border border-border/70 bg-background/40 py-2.5"
                    >
                      <div className="font-heading text-2xl leading-none">{v}</div>
                      <div className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                        {l}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-6 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  What’s included
                </div>
                <ul className="mt-3 flex-1 space-y-2.5 text-sm">
                  {p.highlights.map((h) => (
                    <li key={h} className="flex gap-2.5">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <Check className="h-3 w-3" aria-hidden />
                      </span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-7">
                  {!viewer.signedIn ? (
                    <Link
                      href={`/login?mode=signup&next=${encodeURIComponent('/pricing')}`}
                      className={cn(
                        'inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold',
                        p.highlighted ? 'btn-glow' : 'btn-ghost',
                      )}
                    >
                      Choose {p.name} <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  ) : isCurrent ? (
                    <div className="inline-flex h-12 w-full items-center justify-center rounded-full border border-success/40 bg-success/10 text-sm font-medium text-success-foreground dark:text-success">
                      Your current plan
                    </div>
                  ) : isRequested ? (
                    <div className="inline-flex h-12 w-full items-center justify-center rounded-full border border-primary/40 bg-primary/10 px-3 text-center text-sm font-medium text-primary">
                      Requested — we’ll confirm shortly
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => request(p.id, p.buyable[interval])}
                      disabled={busy !== null}
                      className={cn(
                        'inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold disabled:opacity-60',
                        p.highlighted ? 'btn-glow' : 'btn-ghost',
                      )}
                    >
                      {busy === p.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : null}
                      {p.buyable[interval]
                        ? viewer.currentPlanId
                          ? `Switch to ${p.name}`
                          : `Subscribe to ${p.name}`
                        : viewer.currentPlanId
                          ? `Request ${p.name}`
                          : `Choose ${p.name}`}
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-4 text-center text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p className="mx-auto mt-8 max-w-2xl text-center text-xs text-muted-foreground">
        {anyBuyable
          ? 'Secure card payments by Stripe. Cancel or change plan any time from your account. Plans without an online price can be requested and we’ll set them up for you.'
          : 'Online card payments are coming soon. Until then, choosing a plan sends a request and we activate it for you — you are never charged automatically.'}
      </p>

      {/* Compare plans (from the same admin-managed limits and features) */}
      <div className="glass mt-14 overflow-hidden rounded-3xl">
        <TableScroller label="Compare plans table" hintClassName="px-4 pb-4" pinnedFirstColumn>
          <table className="w-full min-w-[30rem] text-sm sm:min-w-[620px]">
            <caption className="sr-only">Compare plans</caption>
            <thead>
              <tr className="border-b border-border">
                <th
                  scope="col"
                  className="px-6 py-4 text-left max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:w-36 max-sm:bg-card max-sm:px-4 max-sm:shadow-[inset_-1px_0_0_var(--border)]"
                >
                  <span className="font-heading text-xl">Compare plans</span>
                </th>
                {plans.map((p) => (
                  <th
                    key={p.id}
                    scope="col"
                    className={cn(
                      'font-heading px-4 py-4 text-center text-lg',
                      p.highlighted && 'text-primary',
                    )}
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                [
                  'Store audits per month',
                  (p: PricingPlan) => limitText(p.limits.auditsPerMonth, ''),
                ],
                [
                  'Different stores per month',
                  (p: PricingPlan) => limitText(p.limits.storesPerMonth, ''),
                ],
                ['Audit history', (p: PricingPlan) => historyText(p.limits.historyDays)],
              ].map(([label, fn]) => (
                <tr key={label as string} className="border-b border-border/60">
                  <th
                    scope="row"
                    className="px-6 py-3 text-left font-normal text-muted-foreground max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:w-36 max-sm:bg-card max-sm:px-4 max-sm:shadow-[inset_-1px_0_0_var(--border)]"
                  >
                    {label as string}
                  </th>
                  {plans.map((p) => (
                    <td key={p.id} className="px-4 py-3 text-center font-medium tabular-nums">
                      {(fn as (p: PricingPlan) => string)(p).trim()}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-b border-border/60">
                <th
                  scope="row"
                  className="px-6 py-3 text-left font-normal text-muted-foreground max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:w-36 max-sm:bg-card max-sm:px-4 max-sm:shadow-[inset_-1px_0_0_var(--border)]"
                >
                  Full CRO, UX, speed, SEO & analytics audit
                </th>
                {plans.map((p) => (
                  <td key={p.id} className="px-4 py-3">
                    <Check className="mx-auto h-4 w-4 text-success" aria-label="Included" />
                  </td>
                ))}
              </tr>
              {(Object.keys(FEATURE_LABELS) as Array<keyof PlanFeatures>).map((k) => (
                <tr key={k} className="border-b border-border/60 last:border-0">
                  <th
                    scope="row"
                    className="px-6 py-3 text-left font-normal text-muted-foreground max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:w-36 max-sm:bg-card max-sm:px-4 max-sm:shadow-[inset_-1px_0_0_var(--border)]"
                  >
                    {FEATURE_LABELS[k]}
                  </th>
                  {plans.map((p) => (
                    <td key={p.id} className="px-4 py-3">
                      {p.features[k] ? (
                        <Check className="mx-auto h-4 w-4 text-success" aria-label="Included" />
                      ) : (
                        <Minus
                          className="mx-auto h-4 w-4 text-muted-foreground/60"
                          aria-label="Not included"
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroller>
      </div>
    </div>
  );
}
