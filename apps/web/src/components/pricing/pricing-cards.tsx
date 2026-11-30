'use client';

import Link from 'next/link';
import { Check, Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@storelens/ui';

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
}

type Viewer =
  | { signedIn: false }
  | { signedIn: true; currentPlanId: string | null; pendingPlanId: string | null };

/**
 * Three plan cards with a monthly/yearly toggle. Prices come from the admin-managed plans;
 * an unset price reads "Pricing coming soon". Signed-in users request a plan (an admin
 * activates it until online payments exist); visitors are sent to sign-up.
 */
export function PricingCards({ plans, viewer }: { plans: PricingPlan[]; viewer: Viewer }) {
  const [interval, setInterval] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState<string | null>(null);
  const [requested, setRequested] = useState<string | null>(
    viewer.signedIn ? viewer.pendingPlanId : null,
  );
  const [error, setError] = useState<string | null>(null);
  const anyYearly = plans.some((p) => p.yearly);

  async function request(planId: string) {
    setBusy(planId);
    setError(null);
    const res = await fetch('/api/account/plan-request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId, interval }),
    });
    setBusy(null);
    if (res.ok) setRequested(planId);
    else {
      const d = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setError(d.error?.message ?? 'Could not send the request.');
    }
  }

  return (
    <div>
      <div className="flex justify-center">
        <div
          role="radiogroup"
          aria-label="Billing period"
          className="inline-flex rounded-xl border border-border bg-card p-1 text-sm shadow-elevated"
        >
          {(['month', 'year'] as const).map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={interval === i}
              onClick={() => setInterval(i)}
              className={cn(
                'rounded-lg px-4 py-1.5 transition-colors',
                interval === i
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {i === 'month' ? 'Monthly' : 'Yearly'}
            </button>
          ))}
        </div>
      </div>
      {interval === 'year' && !anyYearly ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Yearly pricing will be announced soon.
        </p>
      ) : null}

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        {plans.map((p) => {
          const price = interval === 'month' ? p.monthly : p.yearly;
          const isCurrent = viewer.signedIn && viewer.currentPlanId === p.id;
          const isRequested = requested === p.id;
          return (
            <article
              key={p.id}
              className={cn(
                'relative flex flex-col rounded-2xl border bg-card p-6 shadow-elevated transition-colors',
                p.highlighted
                  ? 'border-primary/60 ring-1 ring-primary/30'
                  : 'border-border hover:border-foreground/20',
              )}
            >
              {p.highlighted ? (
                <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                  <Sparkles className="h-3 w-3" aria-hidden /> Most popular
                </span>
              ) : null}
              <h3 className="text-lg font-semibold">{p.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>
              <div className="mt-5 min-h-[56px]">
                {price ? (
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-semibold tracking-tight tabular-nums">
                      {price}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      /{interval === 'month' ? 'month' : 'year'}
                    </span>
                  </div>
                ) : (
                  <div>
                    <div className="text-2xl font-semibold tracking-tight">Pricing coming soon</div>
                    <div className="text-xs text-muted-foreground">
                      Request access and we’ll confirm the price with you.
                    </div>
                  </div>
                )}
                {interval === 'year' && price && p.yearlySavingPct ? (
                  <div className="mt-1 text-xs text-primary">
                    Save {p.yearlySavingPct}% vs monthly
                  </div>
                ) : null}
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{p.description}</p>
              <ul className="mt-5 flex-1 space-y-2.5 text-sm">
                {p.highlights.map((h) => (
                  <li key={h} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                {!viewer.signedIn ? (
                  <Link
                    href={`/login?mode=signup&next=${encodeURIComponent('/pricing')}`}
                    className={cn(
                      'inline-flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold transition',
                      p.highlighted
                        ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                        : 'border border-border hover:bg-muted',
                    )}
                  >
                    Get started
                  </Link>
                ) : isCurrent ? (
                  <div className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-success/40 bg-success/10 text-sm font-medium text-success-foreground dark:text-success">
                    Your current plan
                  </div>
                ) : isRequested ? (
                  <div className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-center text-sm font-medium text-primary">
                    Requested — we’ll confirm shortly
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => request(p.id)}
                    disabled={busy !== null}
                    className={cn(
                      'inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition disabled:opacity-60',
                      p.highlighted
                        ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                        : 'border border-border hover:bg-muted',
                    )}
                  >
                    {busy === p.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : null}
                    {viewer.currentPlanId ? `Switch to ${p.name}` : `Choose ${p.name}`}
                  </button>
                )}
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
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Online card payments are coming soon. Until then, choosing a plan sends a request and we
        activate it for you — you are never charged automatically.
      </p>
    </div>
  );
}
