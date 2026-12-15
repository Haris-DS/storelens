'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { StoreMetricsInputSchema } from '@storelens/shared';
import { Button, cn } from '@storelens/ui';

export interface StoreMetricsFormProps {
  storeId: string;
  initial: {
    monthlySessions: number;
    conversionRate: number;
    aov: number;
    currency: string;
  } | null;
}

export const CURRENCIES: string[] = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'AED',
  'SAR',
  'INR',
  'PKR',
  'JPY',
];

/**
 * Phase 2 (B1): the merchant's traffic & sales inputs. Values come from Shopify Analytics
 * (Online store sessions, Online store conversion rate, Average order value — last 30 days).
 * Without them the report shows no revenue numbers at all.
 */
export function StoreMetricsForm({ storeId, initial }: StoreMetricsFormProps) {
  const router = useRouter();
  const [sessions, setSessions] = useState(initial ? String(initial.monthlySessions) : '');
  const [cr, setCr] = useState(initial ? (initial.conversionRate * 100).toFixed(2) : '');
  const [aov, setAov] = useState(initial ? String(initial.aov) : '');
  const [currency, setCurrency] = useState(initial?.currency ?? 'USD');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = StoreMetricsInputSchema.safeParse({
      monthlySessions: Number(sessions.replace(/[,\s]/g, '')),
      conversionRate: Number(cr) / 100,
      aov: Number(aov.replace(/[,\s]/g, '')),
      currency: currency.toUpperCase(),
    });
    if (!parsed.success) {
      setError(
        'Check the numbers: sessions as a whole number, conversion rate as a percentage (e.g. 1.8), AOV as an amount.',
      );
      setState('error');
      return;
    }
    setState('saving');
    try {
      const res = await fetch(`/api/stores/${storeId}/metrics`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(body?.error?.message ?? 'Could not save.');
      }
      setState('saved');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
      setState('error');
    }
  }

  const field =
    'w-full rounded-md border border-input bg-background px-3 py-2 text-base pointer-fine:text-sm';

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="store-metrics-form">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">
            Sessions / month
          </span>
          <input
            inputMode="numeric"
            required
            value={sessions}
            onChange={(e) => setSessions(e.target.value)}
            placeholder="42000"
            className={field}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">
            Conversion rate %
          </span>
          <input
            inputMode="decimal"
            required
            value={cr}
            onChange={(e) => setCr(e.target.value)}
            placeholder="1.8"
            className={field}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">
            Average order value
          </span>
          <input
            inputMode="decimal"
            required
            value={aov}
            onChange={(e) => setAov(e.target.value)}
            placeholder="64.50"
            className={field}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Currency</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={field}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Find these in Shopify admin → Analytics (last 30 days): “Online store sessions”, “Online
        store conversion rate” and “Average order value”. Estimates update instantly and are shown
        as ranges with their sources.
      </p>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={state === 'saving'}>
          {state === 'saving' ? 'Saving…' : initial ? 'Update estimates' : 'Show revenue estimates'}
        </Button>
        <span
          role="status"
          className={cn(
            'text-sm',
            state === 'error' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {state === 'saved' ? 'Saved.' : error}
        </span>
      </div>
    </form>
  );
}
