'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PasswordInput } from '../password-input';

/** Set a new password (signed in, or after following a reset link). */
export function PasswordForm({ autoFocus = false }: { autoFocus?: boolean }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError('The passwords do not match.');
    setState('saving');
    const res = await fetch('/api/account/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      setState('saved');
      setPassword('');
      setConfirm('');
      return;
    }
    const data = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } };
    };
    setError(
      Object.values(data.error?.details?.fieldErrors ?? {}).flat()[0] ??
        data.error?.message ??
        'Could not change the password.',
    );
    setState('idle');
  }

  const input =
    'h-11 w-full rounded-xl border border-input bg-background/60 px-3.5 text-base outline-none focus:border-primary focus:ring-4 focus:ring-primary/15';
  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div>
        <label htmlFor="new-password" className="mb-1.5 block text-sm font-medium">
          New password
        </label>
        <PasswordInput
          id="new-password"
          autoComplete="new-password"
          autoFocus={autoFocus}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={input}
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          At least 10 characters, with letters and a number.
        </p>
      </div>
      <div>
        <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium">
          Confirm new password
        </label>
        <PasswordInput
          id="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={input}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {state === 'saved' ? (
        <p className="flex items-center gap-2 text-sm text-success-foreground dark:text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> Password updated.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={state === 'saving' || !password || !confirm}
        className="btn-glow inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
      >
        {state === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        Update password
      </button>
    </form>
  );
}
