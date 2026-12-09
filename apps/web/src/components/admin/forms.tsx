'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { PlanFeatures, PlanLimits, UserStatus } from '@storelens/shared';
import { FEATURE_LABELS } from '@storelens/shared';

const INPUT =
  'h-9 w-full rounded-lg border border-input bg-card px-2.5 text-base pointer-fine:text-sm outline-none focus:border-primary/60';
const LABEL = 'mb-1 block text-xs font-medium text-muted-foreground';

async function send(url: string, method: string, body: unknown): Promise<string | null> {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    const ok = (await res.json().catch(() => ({}))) as { stripe?: string };
    // Saved, but publishing prices to Stripe failed: surface it.
    return ok.stripe && ok.stripe !== 'synced' && ok.stripe !== 'off' ? ok.stripe : null;
  }
  const d = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } };
  };
  const fe = d.error?.details?.fieldErrors;
  return (
    (fe && Object.entries(fe).map(([k, v]) => `${k}: ${v[0]}`)[0]) ??
    d.error?.message ??
    'Request failed.'
  );
}

function useSubmit() {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<string | null>) {
    setState('saving');
    setError(null);
    const err = await fn();
    if (err) {
      setError(err);
      setState('idle');
    } else {
      setState('saved');
      router.refresh();
      setTimeout(() => setState('idle'), 1500);
    }
  }
  return { state, error, run };
}

function SaveRow({
  state,
  error,
  label = 'Save',
}: {
  state: string;
  error: string | null;
  label?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        disabled={state === 'saving'}
        className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {state === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {label}
      </button>
      {state === 'saved' ? (
        <span className="flex items-center gap-1 text-sm text-success-foreground dark:text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> Saved
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

const toMajor = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(2));
const toCents = (v: string) => (v.trim() === '' ? null : Math.round(Number(v) * 100));
const toLimit = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))));
const fromLimit = (n: number | null) => (n == null ? '' : String(n));
const isoDay = (d: string | null) => (d ? d.slice(0, 10) : '');
const dayToIso = (d: string) => (d ? new Date(`${d}T23:59:59Z`).toISOString() : null);

// ---------------------------------------------------------------------------------------------

export interface PlanEditorValue {
  id: string;
  name: string;
  tagline: string;
  description: string;
  priceMonthlyCents: number | null;
  priceYearlyCents: number | null;
  currency: string;
  limits: PlanLimits;
  features: PlanFeatures;
  highlights: string[];
  highlighted: boolean;
  active: boolean;
}

/** Edit one plan. Prices in major units (49.00); empty = "Pricing coming soon". Empty limit = unlimited. */
export function PlanEditor({ plan }: { plan: PlanEditorValue }) {
  const { state, error, run } = useSubmit();
  const [v, setV] = useState({
    name: plan.name,
    tagline: plan.tagline,
    description: plan.description,
    monthly: toMajor(plan.priceMonthlyCents),
    yearly: toMajor(plan.priceYearlyCents),
    currency: plan.currency,
    audits: fromLimit(plan.limits.auditsPerMonth),
    stores: fromLimit(plan.limits.storesPerMonth),
    history: fromLimit(plan.limits.historyDays),
    features: plan.features,
    highlights: plan.highlights.length ? plan.highlights : [''],
    highlighted: plan.highlighted,
    active: plan.active,
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV({ ...v, [k]: e.target.value });

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() =>
      send(`/api/admin/plans/${plan.id}`, 'PUT', {
        name: v.name,
        tagline: v.tagline,
        description: v.description,
        priceMonthlyCents: toCents(v.monthly),
        priceYearlyCents: toCents(v.yearly),
        currency: v.currency.toUpperCase(),
        limits: {
          auditsPerMonth: toLimit(v.audits),
          storesPerMonth: toLimit(v.stores),
          historyDays: toLimit(v.history),
        },
        features: v.features,
        highlights: v.highlights.map((s) => s.trim()).filter(Boolean),
        highlighted: v.highlighted,
        active: v.active,
      }),
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Name">
          <input className={INPUT} value={v.name} onChange={set('name')} />
        </Field>
        <Field label="Tagline">
          <input className={INPUT} value={v.tagline} onChange={set('tagline')} />
        </Field>
        <Field label="Currency" hint="3-letter code, e.g. USD">
          <input className={INPUT} value={v.currency} onChange={set('currency')} maxLength={3} />
        </Field>
      </div>
      <Field label="Description">
        <input className={INPUT} value={v.description} onChange={set('description')} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(
          [
            ['monthly', 'Monthly price', 'e.g. 49.00', 'Removed = “Pricing coming soon”'],
            ['yearly', 'Yearly price', 'e.g. 490.00', 'Removed = yearly billing not offered'],
          ] as const
        ).map(([k, label, ph, hint]) => (
          <Field key={k} label={`${label} (${v.currency || 'USD'})`} hint={hint}>
            <div className="flex gap-2">
              <input
                className={INPUT}
                inputMode="decimal"
                value={v[k]}
                onChange={set(k)}
                placeholder={ph}
              />
              <button
                type="button"
                disabled={!v[k]}
                onClick={() => setV({ ...v, [k]: '' })}
                className="shrink-0 rounded-lg border border-border px-3 text-xs hover:bg-muted disabled:opacity-40"
              >
                Remove price
              </button>
            </div>
          </Field>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Audits / month" hint="Empty = unlimited">
          <input className={INPUT} inputMode="numeric" value={v.audits} onChange={set('audits')} />
        </Field>
        <Field label="Stores / month" hint="Empty = unlimited">
          <input className={INPUT} inputMode="numeric" value={v.stores} onChange={set('stores')} />
        </Field>
        <Field label="History (days)" hint="Empty = unlimited">
          <input
            className={INPUT}
            inputMode="numeric"
            value={v.history}
            onChange={set('history')}
          />
        </Field>
      </div>
      <fieldset>
        <legend className={LABEL}>Features</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.keys(FEATURE_LABELS) as Array<keyof PlanFeatures>).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={v.features[k]}
                onChange={(e) => setV({ ...v, features: { ...v.features, [k]: e.target.checked } })}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              {FEATURE_LABELS[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_1fr]">
        <fieldset>
          <legend className={LABEL}>Pricing card items</legend>
          <p className="mb-2 text-xs text-muted-foreground">
            Shown as the ✓ list on the card. Only list features that exist. Up to 14.
          </p>
          <ol className="space-y-2">
            {v.highlights.map((h, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                <input
                  className={INPUT}
                  value={h}
                  maxLength={140}
                  placeholder="e.g. 25 store audits per month"
                  aria-label={`Card item ${i + 1}`}
                  onChange={(e) => {
                    const next = [...v.highlights];
                    next[i] = e.target.value;
                    setV({ ...v, highlights: next });
                  }}
                />
                <button
                  type="button"
                  aria-label={`Move item ${i + 1} up`}
                  disabled={i === 0}
                  onClick={() => {
                    const next = [...v.highlights];
                    [next[i - 1], next[i]] = [next[i] ?? '', next[i - 1] ?? ''];
                    setV({ ...v, highlights: next });
                  }}
                  className="h-9 w-8 shrink-0 rounded-lg border border-border text-xs hover:bg-muted disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move item ${i + 1} down`}
                  disabled={i === v.highlights.length - 1}
                  onClick={() => {
                    const next = [...v.highlights];
                    [next[i + 1], next[i]] = [next[i] ?? '', next[i + 1] ?? ''];
                    setV({ ...v, highlights: next });
                  }}
                  className="h-9 w-8 shrink-0 rounded-lg border border-border text-xs hover:bg-muted disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Remove item ${i + 1}`}
                  onClick={() =>
                    setV({
                      ...v,
                      highlights:
                        v.highlights.length > 1 ? v.highlights.filter((_, j) => j !== i) : [''],
                    })
                  }
                  className="h-9 w-8 shrink-0 rounded-lg border border-border text-xs text-destructive hover:bg-destructive/10"
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            disabled={v.highlights.length >= 14}
            onClick={() => setV({ ...v, highlights: [...v.highlights, ''] })}
            className="mt-2 rounded-lg border border-dashed border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-40"
          >
            + Add item
          </button>
        </fieldset>
        <div>
          <div className={LABEL}>Card preview</div>
          <div
            className={`rounded-2xl border bg-card p-5 ${v.highlighted ? 'border-primary' : 'border-border'} ${v.active ? '' : 'opacity-50'}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-lg font-bold">{v.name || 'Plan name'}</div>
                <div className="text-xs text-muted-foreground">{v.tagline}</div>
              </div>
              {v.highlighted ? (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold uppercase text-primary-foreground">
                  Popular
                </span>
              ) : null}
            </div>
            <div className="mt-3 text-2xl font-bold">
              {v.monthly ? `${v.monthly} ${v.currency || 'USD'}` : 'Coming soon'}
              {v.monthly ? (
                <span className="text-xs font-normal text-muted-foreground"> /month</span>
              ) : null}
            </div>
            {v.yearly ? (
              <div className="text-xs text-muted-foreground">
                or {v.yearly} {v.currency || 'USD'} /year
              </div>
            ) : null}
            <ul className="mt-3 space-y-1.5 text-sm">
              {v.highlights
                .filter((h) => h.trim())
                .map((h, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-primary">✓</span> {h}
                  </li>
                ))}
            </ul>
            {!v.active ? (
              <p className="mt-3 text-xs text-muted-foreground">Hidden from the pricing page</p>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={v.highlighted}
            onChange={(e) => setV({ ...v, highlighted: e.target.checked })}
            className="h-4 w-4 accent-[var(--primary)]"
          />{' '}
          Highlight as “Most popular”
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={v.active}
            onChange={(e) => setV({ ...v, active: e.target.checked })}
            className="h-4 w-4 accent-[var(--primary)]"
          />{' '}
          Visible on pricing page
        </label>
      </div>
      <SaveRow state={state} error={error} label="Save plan" />
    </form>
  );
}

// ---------------------------------------------------------------------------------------------

export interface UserEditorValue {
  id: string;
  status: UserStatus;
  isSelf: boolean;
  subscription: {
    planId: string;
    status: string;
    interval: 'month' | 'year';
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    notes: string | null;
  } | null;
  plans: Array<{ id: string; name: string }>;
  /** Subscriptions are owner-only: staff admins see account status only. */
  canEditBilling: boolean;
}

/** Account status + manual subscription management for one user. */
export function UserEditor({ user }: { user: UserEditorValue }) {
  const { state, error, run } = useSubmit();
  const [status, setStatus] = useState(user.status);
  const [hasSub, setHasSub] = useState(Boolean(user.subscription));
  const [sub, setSub] = useState({
    planId: user.subscription?.planId ?? user.plans[0]?.id ?? 'basic',
    status: user.subscription?.status ?? 'active',
    interval: user.subscription?.interval ?? 'month',
    trialEndsAt: isoDay(user.subscription?.trialEndsAt ?? null),
    currentPeriodEnd: isoDay(user.subscription?.currentPeriodEnd ?? null),
    notes: user.subscription?.notes ?? '',
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() =>
      send(`/api/admin/users/${user.id}`, 'PATCH', {
        status,
        ...(user.canEditBilling ? { subscription: subscriptionPayload() } : {}),
      }),
    );
  }

  function subscriptionPayload() {
    return hasSub
      ? {
          planId: sub.planId,
          status: sub.status,
          interval: sub.interval,
          trialEndsAt: dayToIso(sub.trialEndsAt),
          currentPeriodEnd: dayToIso(sub.currentPeriodEnd),
          notes: sub.notes.trim() || null,
        }
      : null;
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Account status">
        <select
          className={INPUT}
          value={status}
          onChange={(e) => setStatus(e.target.value as UserStatus)}
          disabled={user.isSelf}
        >
          {user.status === 'pending' ? <option value="pending">Waiting for approval</option> : null}
          <option value="active">Active</option>
          <option value="suspended">Suspended (cannot run audits)</option>
          <option value="rejected">Rejected (sign-up declined)</option>
        </select>
      </Field>
      {!user.canEditBilling ? (
        <p className="text-xs text-muted-foreground">
          Subscriptions are managed by the super admin.
        </p>
      ) : null}
      <label className={user.canEditBilling ? 'flex items-center gap-2 text-sm' : 'hidden'}>
        <input
          type="checkbox"
          checked={hasSub}
          onChange={(e) => setHasSub(e.target.checked)}
          className="h-4 w-4 accent-[var(--primary)]"
        />
        Has a subscription (unchecked = free tier)
      </label>
      {hasSub && user.canEditBilling ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Plan">
            <select
              className={INPUT}
              value={sub.planId}
              onChange={(e) => setSub({ ...sub, planId: e.target.value })}
            >
              {user.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select
              className={INPUT}
              value={sub.status}
              onChange={(e) => setSub({ ...sub, status: e.target.value })}
            >
              {['trialing', 'active', 'past_due', 'canceled', 'expired'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Billing">
            <select
              className={INPUT}
              value={sub.interval}
              onChange={(e) => setSub({ ...sub, interval: e.target.value as 'month' | 'year' })}
            >
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
            </select>
          </Field>
          <Field label="Trial ends" hint="Required for trialing">
            <input
              type="date"
              className={INPUT}
              value={sub.trialEndsAt}
              onChange={(e) => setSub({ ...sub, trialEndsAt: e.target.value })}
            />
          </Field>
          <Field label="Current period ends" hint="Empty = open-ended">
            <input
              type="date"
              className={INPUT}
              value={sub.currentPeriodEnd}
              onChange={(e) => setSub({ ...sub, currentPeriodEnd: e.target.value })}
            />
          </Field>
          <Field label="Notes">
            <input
              className={INPUT}
              value={sub.notes}
              onChange={(e) => setSub({ ...sub, notes: e.target.value })}
            />
          </Field>
        </div>
      ) : null}
      <SaveRow state={state} error={error} label="Save changes" />
    </form>
  );
}

// ---------------------------------------------------------------------------------------------

/** Approving grants a paid plan: owner (super admin) only. Any staff member can reject. */
export function RequestActions({ id, canApprove }: { id: string; canApprove: boolean }) {
  const { state, error, run } = useSubmit();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={state === 'saving' || !canApprove}
        title={canApprove ? undefined : 'Only the owner can activate paid plans.'}
        onClick={() =>
          void run(() => send(`/api/admin/plan-requests/${id}`, 'POST', { decision: 'approve' }))
        }
        className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        Approve & activate
      </button>
      <button
        type="button"
        disabled={state === 'saving'}
        onClick={() =>
          void run(() => send(`/api/admin/plan-requests/${id}`, 'POST', { decision: 'reject' }))
        }
        className="h-8 rounded-lg border border-border px-3 text-xs hover:bg-muted disabled:opacity-60"
      >
        Reject
      </button>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

export function SettingsForm({
  signup,
  freeTier,
  plans,
}: {
  signup: { planId: string | null; trialDays: number; requireApproval: boolean };
  freeTier: PlanLimits;
  plans: Array<{ id: string; name: string }>;
}) {
  const { state, error, run } = useSubmit();
  const [v, setV] = useState({
    planId: signup.planId ?? '',
    trialDays: String(signup.trialDays),
    requireApproval: signup.requireApproval,
    audits: fromLimit(freeTier.auditsPerMonth),
    stores: fromLimit(freeTier.storesPerMonth),
    history: fromLimit(freeTier.historyDays),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() =>
      send('/api/admin/settings', 'PUT', {
        signup: {
          planId: v.planId || null,
          trialDays: Math.max(0, Math.round(Number(v.trialDays) || 0)),
          requireApproval: v.requireApproval,
        },
        freeTier: {
          auditsPerMonth: toLimit(v.audits),
          storesPerMonth: toLimit(v.stores),
          historyDays: toLimit(v.history),
        },
      }),
    );
  }
  return (
    <form onSubmit={submit} className="space-y-6">
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">New sign-ups</legend>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={v.requireApproval}
            onChange={(e) => setV({ ...v, requireApproval: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
          />
          <span>
            Approve new accounts before they can use StoreLens
            <span className="block text-xs text-muted-foreground">
              New sign-ups wait in Admin → Users until you approve or reject them. Their trial
              starts when you approve.
            </span>
          </span>
        </label>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Free trial for new accounts</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Trial plan">
            <select
              className={INPUT}
              value={v.planId}
              onChange={(e) => setV({ ...v, planId: e.target.value })}
            >
              <option value="">No trial (start on free tier)</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Trial length (days)">
            <input
              className={INPUT}
              inputMode="numeric"
              value={v.trialDays}
              onChange={(e) => setV({ ...v, trialDays: e.target.value })}
            />
          </Field>
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Free tier (no current plan)</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Audits / month" hint="Empty = unlimited">
            <input
              className={INPUT}
              inputMode="numeric"
              value={v.audits}
              onChange={(e) => setV({ ...v, audits: e.target.value })}
            />
          </Field>
          <Field label="Stores / month" hint="Empty = unlimited">
            <input
              className={INPUT}
              inputMode="numeric"
              value={v.stores}
              onChange={(e) => setV({ ...v, stores: e.target.value })}
            />
          </Field>
          <Field label="History (days)" hint="Empty = unlimited">
            <input
              className={INPUT}
              inputMode="numeric"
              value={v.history}
              onChange={(e) => setV({ ...v, history: e.target.value })}
            />
          </Field>
        </div>
      </fieldset>
      <SaveRow state={state} error={error} label="Save settings" />
    </form>
  );
}

/** Admin: full refund of a card payment (confirms first; Stripe processes it). */
export function RefundButton({ id, label }: { id: string; label: string }) {
  const { state, error, run } = useSubmit();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={state === 'saving'}
        onClick={() => {
          if (
            window.confirm(
              `Refund ${label} in full? This sends the money back to the customer’s card and cannot be undone.`,
            )
          )
            void run(() => send(`/api/admin/payments/${id}/refund`, 'POST', {}));
        }}
        className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-60"
      >
        {state === 'saving' ? 'Refunding…' : 'Refund'}
      </button>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </span>
  );
}

/** Admin: publish a plan's prices to Stripe now. */
export function StripeSyncButton({ planId }: { planId: string }) {
  const { state, error, run } = useSubmit();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={state === 'saving'}
        onClick={() => void run(() => send(`/api/admin/plans/${planId}/stripe-sync`, 'POST', {}))}
        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-60"
      >
        {state === 'saving' ? 'Syncing…' : state === 'saved' ? 'Synced' : 'Sync prices to Stripe'}
      </button>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </span>
  );
}

/** Super admin: appoint a user as staff admin, or remove admin access. */
export function StaffRoleControl({ id, role }: { id: string; role: 'user' | 'admin' }) {
  const { state, error, run } = useSubmit();
  const next = role === 'admin' ? 'user' : 'admin';
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span>
        Role: <strong>{role === 'admin' ? 'Staff admin' : 'Customer'}</strong>
      </span>
      <button
        type="button"
        disabled={state === 'saving'}
        onClick={() => {
          const msg =
            next === 'admin'
              ? 'Give this user staff admin access (users, audits, plan requests)?'
              : 'Remove this user’s admin access?';
          if (window.confirm(msg))
            void run(() => send(`/api/admin/users/${id}`, 'PATCH', { role: next }));
        }}
        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-60"
      >
        {next === 'admin' ? 'Make staff admin' : 'Remove admin access'}
      </button>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}
