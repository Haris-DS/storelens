'use client';

import { CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { BUDGET_RANGE_LABELS, BUDGET_RANGES, type BudgetRange } from '@storelens/shared';
import { Button, Input } from '@storelens/ui';

/** "Get this done for you" → Lead (PRD §6). Includes a honeypot field. */
export function LeadForm({ auditId }: { auditId: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payload = {
      auditId,
      name: String(form.get('name') ?? ''),
      email: String(form.get('email') ?? ''),
      phone: String(form.get('phone') ?? '') || undefined,
      budgetRange: (String(form.get('budgetRange') ?? '') || undefined) as BudgetRange | undefined,
      message: String(form.get('message') ?? '') || undefined,
      website: String(form.get('website') ?? ''),
    };
    setState('sending');
    setError(null);
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) setState('sent');
    else {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setError(data.error?.message ?? 'Could not send your request. Please try again.');
      setState('error');
    }
  }

  if (state === 'sent') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-success/40 bg-success/10 p-4 text-sm">
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-success-foreground"
          aria-hidden="true"
        />
        <p>
          Thanks — we received your request and will reply within one business day with a plan and a
          quote.
        </p>
      </div>
    );
  }

  return (
    <form id="lead-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-1">
        <label htmlFor="lead-name" className="text-sm font-medium">
          Your name
        </label>
        <Input id="lead-name" name="name" required autoComplete="name" className="mt-1" />
      </div>
      <div className="sm:col-span-1">
        <label htmlFor="lead-email" className="text-sm font-medium">
          Email
        </label>
        <Input
          id="lead-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="mt-1"
        />
      </div>
      <div className="sm:col-span-1">
        <label htmlFor="lead-phone" className="text-sm font-medium">
          Phone / WhatsApp <span className="text-muted-foreground">(optional)</span>
        </label>
        <Input id="lead-phone" name="phone" type="tel" autoComplete="tel" className="mt-1" />
      </div>
      <div className="sm:col-span-1">
        <label htmlFor="lead-budget" className="text-sm font-medium">
          Budget <span className="text-muted-foreground">(optional)</span>
        </label>
        <select
          id="lead-budget"
          name="budgetRange"
          className="mt-1 flex h-11 w-full rounded-lg border border-input bg-background px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Select a range</option>
          {BUDGET_RANGES.map((b) => (
            <option key={b} value={b}>
              {BUDGET_RANGE_LABELS[b]}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="lead-message" className="text-sm font-medium">
          What would you like help with? <span className="text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="lead-message"
          name="message"
          rows={3}
          maxLength={2000}
          className="mt-1 flex w-full rounded-lg border border-input bg-background px-3.5 py-2 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      {/* Honeypot: hidden from humans, filled by bots. */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="lead-website">Website</label>
        <input id="lead-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : 'Request a quote'}
        </Button>
        <span className="text-xs text-muted-foreground">
          We reply within one business day. No commitment.
        </span>
      </div>
      {error ? (
        <p role="alert" className="sm:col-span-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
