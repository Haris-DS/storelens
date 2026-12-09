'use client';

import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';

const FIELD =
  'mt-1 w-full rounded-lg border border-input bg-background/80 px-2.5 py-1.5 text-base pointer-fine:text-sm outline-none focus:border-primary';

/**
 * Contact form shown inside the website assistant. Visitors type their details here, not in the
 * chat, and the form posts straight to /api/leads: the AI provider never sees them (SR-08).
 */
export function ChatContactForm({ need }: { need: string }) {
  const id = useId();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const message = String(form.get('message') ?? '').trim();
    setState('sending');
    setError(null);
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: String(form.get('name') ?? ''),
        email: String(form.get('email') ?? ''),
        phone: String(form.get('phone') ?? '').trim() || undefined,
        message: message ? `Via the website assistant. Need: ${message}` : undefined,
        source: 'ai-chat',
        website: String(form.get('website') ?? ''),
      }),
    }).catch(() => null);
    if (res?.ok) {
      setState('sent');
      return;
    }
    const data = (await res?.json().catch(() => ({}))) as { error?: { message?: string } };
    setError(data?.error?.message ?? 'Could not send your details. Please try again.');
    setState('error');
  }

  if (state === 'sent')
    return (
      <p className="flex items-start gap-1.5 text-xs text-primary">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Thanks, your details
        were sent to the StoreLens CRO team. We&apos;ll reply by email.
      </p>
    );

  return (
    <form
      onSubmit={submit}
      aria-label="Contact the StoreLens CRO team"
      className="mt-1 space-y-2 rounded-xl border border-border bg-background/60 p-3"
    >
      <div>
        <label htmlFor={`${id}-name`} className="text-xs font-medium">
          Your name
        </label>
        <input
          id={`${id}-name`}
          name="name"
          required
          maxLength={120}
          autoComplete="name"
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-email`} className="text-xs font-medium">
          Email
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-phone`} className="text-xs font-medium">
          Phone / WhatsApp <span className="text-muted-foreground">(optional)</span>
        </label>
        <input
          id={`${id}-phone`}
          name="phone"
          type="tel"
          maxLength={40}
          autoComplete="tel"
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-message`} className="text-xs font-medium">
          What would you like help with?
        </label>
        <textarea
          id={`${id}-message`}
          name="message"
          rows={2}
          maxLength={600}
          defaultValue={need}
          className={`${FIELD} resize-none`}
        />
      </div>
      {/* Honeypot: hidden from humans, filled by bots. */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor={`${id}-website`}>Website</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button
        type="submit"
        disabled={state === 'sending'}
        className="btn-glow w-full rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
      >
        {state === 'sending' ? 'Sending…' : 'Send to the CRO team'}
      </button>
      <p className="text-[10px] leading-snug text-muted-foreground">
        These details go to the StoreLens team only, not to the AI. By sending, you agree that we
        may contact you about this request. See our{' '}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>
        .
      </p>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
