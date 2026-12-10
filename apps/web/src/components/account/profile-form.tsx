'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

const INPUT =
  'h-11 w-full rounded-xl border border-input bg-background/60 px-3.5 text-base pointer-fine:text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15';

export function ProfileForm({
  initial,
  email,
  storeUrlOptional = false,
}: {
  initial: { firstName: string; lastName: string; phone: string; storeUrl: string };
  email: string;
  /** Staff own no store: their store URL may be left empty (the server enforces the rule). */
  storeUrlOptional?: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setV({ ...v, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('saving');
    setError(null);
    const res = await fetch('/api/account/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(v),
    });
    if (res.ok) {
      setState('saved');
      router.refresh();
      setTimeout(() => setState('idle'), 2000);
      return;
    }
    const d = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } };
    };
    const fe = d.error?.details?.fieldErrors;
    setError((fe && Object.values(fe).flat()[0]) ?? d.error?.message ?? 'Could not save.');
    setState('idle');
  }

  const fields: Array<[keyof typeof v, string, string, string]> = [
    ['firstName', 'First name', 'text', 'given-name'],
    ['lastName', 'Last name', 'text', 'family-name'],
    ['phone', 'Phone number', 'tel', 'tel'],
    ['storeUrl', storeUrlOptional ? 'Store URL (optional)' : 'Store URL', 'url', 'url'],
  ];
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fields.map(([k, label, type, ac]) => (
          <div key={k}>
            <label htmlFor={`p-${k}`} className="mb-1.5 block text-sm font-medium">
              {label}
            </label>
            <input
              id={`p-${k}`}
              type={type}
              autoComplete={ac}
              value={v[k]}
              onChange={set(k)}
              className={INPUT}
            />
          </div>
        ))}
      </div>
      <div>
        <label htmlFor="p-email" className="mb-1.5 block text-sm font-medium">
          Email
        </label>
        <input id="p-email" value={email} disabled className={`${INPUT} opacity-70`} />
        <p className="mt-1.5 text-xs text-muted-foreground">
          Contact support to change the email you sign in with.
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={state === 'saving'}
        className="btn-glow inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
      >
        {state === 'saving' ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : state === 'saved' ? (
          <CheckCircle2 className="h-4 w-4" aria-hidden />
        ) : null}
        {state === 'saved' ? 'Saved' : 'Save profile'}
      </button>
    </form>
  );
}
