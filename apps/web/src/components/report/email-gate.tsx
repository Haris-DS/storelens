'use client';

import { Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Input } from '@storelens/ui';

/**
 * PRD §6 report gating: email capture → magic link creates the account and attaches the
 * audit (claim cookie). Confirming the email unlocks this report in full (every finding with
 * its evidence) and the progress checklist (decision D5). Implementation steps stay with our
 * CRO developer service, and PDF export remains a plan feature.
 */
export function EmailGate({ auditId, hiddenCount }: { auditId: string; hiddenCount: number }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('sending');
    setMessage(null);
    try {
      const res = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, next: `/audits/${auditId}/report` }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        setState('error');
        setMessage(data.error?.message ?? 'Could not send the link. Please try again.');
        return;
      }
      setState('sent');
    } catch {
      setState('error');
      setMessage('Network error. Please try again.');
    }
  }

  return (
    <section
      id="unlock"
      className="rounded-2xl border border-border bg-gradient-to-b from-muted/60 to-card p-6 text-center sm:p-10"
    >
      <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Lock className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-2xl font-semibold tracking-tight">Unlock the full report</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        {hiddenCount > 0
          ? `${hiddenCount} more finding${hiddenCount === 1 ? '' : 's'} with evidence and impact, `
          : 'Every finding with evidence and impact, '}
        plus a progress checklist. We’ll email you a sign-in link — no password needed.
      </p>
      {state === 'sent' ? (
        <div className="mx-auto mt-6 flex max-w-md items-start gap-3 rounded-lg border border-success/40 bg-success/10 p-4 text-left text-sm">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-success-foreground" aria-hidden="true" />
          <p>
            Check your inbox at <strong>{email}</strong> and click the link to open your full
            report. It can take a minute to arrive — look in spam if you don’t see it.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="mx-auto mt-6 flex max-w-md flex-col gap-2 sm:flex-row">
          <label htmlFor="gate-email" className="sr-only">
            Email address
          </label>
          <Input
            id="gate-email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@yourstore.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={state === 'sending'}
          />
          <Button type="submit" disabled={state === 'sending' || !email} className="shrink-0">
            {state === 'sending' ? 'Sending…' : 'Email me the full report'}
          </Button>
        </form>
      )}
      {message ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {message}
        </p>
      ) : null}
      <p className="mt-4 text-xs text-muted-foreground">
        No spam. The link signs you in and saves this audit to your account.
      </p>
    </section>
  );
}
