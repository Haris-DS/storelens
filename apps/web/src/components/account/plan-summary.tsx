import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import type { Entitlements } from '@storelens/shared';
import { cn } from '@storelens/ui';
import { daysUntil } from '@/lib/dates';

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit == null ? 0 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  const left = limit == null ? null : Math.max(0, limit - used);
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">
          <span className="font-semibold">{used}</span>
          <span className="text-muted-foreground"> / {limit ?? '∞'}</span>
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn(
            'h-full rounded-full',
            pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-primary',
          )}
          style={{ width: limit == null ? '8%' : `${pct}%` }}
        />
      </div>
      <div className="mt-1 text-xs text-muted-foreground">
        {left == null ? 'Unlimited' : `${left} remaining this month`}
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  trialing: 'Trial',
  active: 'Active',
  past_due: 'Payment due',
  canceled: 'Canceled',
  expired: 'Trial ended',
  none: 'No plan',
};

/** Current plan, trial state and this month's usage (customer dashboard and account page). */
export function PlanSummary({
  ent,
  usage,
  pendingRequest,
}: {
  ent: Entitlements;
  usage: { audits: number; stores: number };
  pendingRequest?: { planName: string } | null;
}) {
  const trialDaysLeft =
    ent.status === 'trialing' && ent.trialEndsAt ? daysUntil(ent.trialEndsAt) : null;
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-elevated">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Your plan
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-xl font-semibold tracking-tight">{ent.planName}</span>
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-[11px] font-medium',
                ent.source === 'plan'
                  ? 'border-success/30 bg-success/10 text-success-foreground dark:text-success'
                  : 'border-border text-muted-foreground',
              )}
            >
              {ent.source === 'admin' ? 'Admin' : (STATUS_LABEL[ent.status] ?? ent.status)}
            </span>
          </div>
          {trialDaysLeft != null ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {trialDaysLeft} day{trialDaysLeft === 1 ? '' : 's'} left in your free trial.
            </p>
          ) : ent.source === 'free' ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Free tier limits apply. Upgrade for more audits and intelligence features.
            </p>
          ) : null}
          {pendingRequest ? (
            <p className="mt-1 text-sm text-primary">
              Change to {pendingRequest.planName} requested — we’ll confirm shortly.
            </p>
          ) : null}
        </div>
        {ent.source !== 'admin' ? (
          <Link
            href="/pricing"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-sm font-medium text-background hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden />{' '}
            {ent.source === 'plan' ? 'Change plan' : 'Upgrade'}
          </Link>
        ) : null}
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
        <UsageBar label="Audits this month" used={usage.audits} limit={ent.limits.auditsPerMonth} />
        <UsageBar label="Stores this month" used={usage.stores} limit={ent.limits.storesPerMonth} />
      </div>
    </div>
  );
}
