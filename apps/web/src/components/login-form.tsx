'use client';

import { CheckCircle2, KeyRound, Loader2, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { cn } from '@storelens/ui';

const ERRORS: Record<string, string> = {
  link_invalid: 'That link is invalid or has expired. Request a new one below.',
  not_configured: 'Sign-in is not configured on this deployment yet.',
  oauth_failed: 'Google sign-in failed. Please try again or use email.',
};

type Mode = 'signin' | 'signup' | 'forgot' | 'link';

const INPUT =
  'h-12 w-full rounded-2xl border border-input bg-background/60 px-4 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15';

async function post(
  url: string,
  body: unknown,
): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

function errorMessage(data: Record<string, unknown>, fallback: string): string {
  const e = data.error as
    { message?: string; details?: { fieldErrors?: Record<string, string[]> } } | undefined;
  const field = e?.details?.fieldErrors
    ? Object.values(e.details.fieldErrors).flat()[0]
    : undefined;
  return field ?? e?.message ?? fallback;
}

/**
 * Sign in with email + password (default), create an account, reset a forgotten password, or
 * use a one-time email link. Passwords are handled by Supabase Auth (hashed there, never here).
 */
export function LoginForm({
  next,
  configured,
  initialError,
  initialMode = 'signin',
}: {
  next: string;
  configured: boolean;
  initialError: string | null;
  initialMode?: Mode;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    initialError ? (ERRORS[initialError] ?? 'Something went wrong.') : null,
  );

  if (!configured)
    return (
      <p className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
        {ERRORS['not_configured']}
      </p>
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signin') {
        const r = await post('/api/auth/password', { email, password, next });
        if (!r.ok) return setError(errorMessage(r.data, 'Could not sign in.'));
        router.replace(typeof r.data.next === 'string' ? r.data.next : next);
        router.refresh();
        return;
      }
      if (mode === 'signup') {
        const r = await post('/api/auth/signup', { email, password, next });
        if (!r.ok) return setError(errorMessage(r.data, 'Could not create the account.'));
        return setDone(`Check ${email} to confirm your account, then sign in.`);
      }
      if (mode === 'forgot') {
        const r = await post('/api/auth/reset', { email });
        if (!r.ok) return setError(errorMessage(r.data, 'Could not send the reset email.'));
        return setDone(`If an account exists for ${email}, a reset link is on its way.`);
      }
      const r = await post('/api/auth/magic-link', { email, next });
      if (!r.ok) return setError(errorMessage(r.data, 'Could not send the link.'));
      setDone(`Check ${email} for your sign-in link. It may take a minute.`);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4 text-sm">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
        <div>
          <p>{done}</p>
          <button
            type="button"
            className="mt-2 text-primary underline-offset-2 hover:underline"
            onClick={() => {
              setDone(null);
              setMode('signin');
            }}
          >
            Back to sign in
          </button>
        </div>
      </div>
    );

  const showPassword = mode === 'signin' || mode === 'signup';
  const cta = {
    signin: 'Sign in',
    signup: 'Create account',
    forgot: 'Send reset link',
    link: 'Email me a sign-in link',
  }[mode];

  return (
    <div className="space-y-5">
      {mode === 'signin' || mode === 'signup' ? (
        <div
          role="tablist"
          aria-label="Account"
          className="grid grid-cols-2 rounded-full border border-border bg-background/50 p-1 text-sm"
        >
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn(
                'rounded-full py-2 font-medium transition-colors',
                mode === m ? 'btn-glow' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@yourstore.com"
            disabled={busy}
            className={INPUT}
          />
        </div>
        {showPassword ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="login-password" className="text-sm font-medium">
                Password
              </label>
              {mode === 'signin' ? (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                  }}
                >
                  Forgot password?
                </button>
              ) : null}
            </div>
            <input
              id="login-password"
              type="password"
              required
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              className={INPUT}
              aria-describedby={mode === 'signup' ? 'password-help' : undefined}
            />
            {mode === 'signup' ? (
              <p id="password-help" className="mt-1.5 text-xs text-muted-foreground">
                At least 10 characters, with letters and a number.
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy || !email || (showPassword && !password)}
          className="btn-glow inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : mode === 'link' ? (
            <Mail className="h-4 w-4" aria-hidden />
          ) : (
            <KeyRound className="h-4 w-4" aria-hidden />
          )}
          {cta}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {mode !== 'link' ? (
          <button
            type="button"
            className="hover:text-foreground"
            onClick={() => {
              setMode('link');
              setError(null);
            }}
          >
            Use a one-time email link instead
          </button>
        ) : null}
        {mode === 'link' || mode === 'forgot' ? (
          <button
            type="button"
            className="hover:text-foreground"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
          >
            Sign in with a password
          </button>
        ) : null}
      </div>
    </div>
  );
}
