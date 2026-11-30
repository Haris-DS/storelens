'use client';

import { CheckCircle2, KeyRound, Loader2, Mail, MailCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { cn } from '@storelens/ui';
import { PasswordInput } from './password-input';

const ERRORS: Record<string, string> = {
  link_invalid:
    'That link is invalid or has expired. Sign in below, or request a new link if you have not confirmed your email yet.',
  not_configured: 'Sign-in is not configured on this deployment yet.',
  oauth_failed: 'Google sign-in failed. Please try again or use email.',
};

export type AuthMode = 'signin' | 'signup' | 'forgot' | 'link';

const INPUT =
  'h-12 w-full rounded-2xl border border-input bg-background/60 px-4 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15 aria-[invalid=true]:border-destructive';

type FieldErrors = Partial<Record<string, string>>;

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

function readError(
  data: Record<string, unknown>,
  fallback: string,
): { message: string; fields: FieldErrors } {
  const e = data.error as
    { message?: string; details?: { fieldErrors?: Record<string, string[]> } } | undefined;
  const fields: FieldErrors = {};
  for (const [k, v] of Object.entries(e?.details?.fieldErrors ?? {})) if (v[0]) fields[k] = v[0];
  const first = Object.values(fields)[0];
  return {
    message: first ? 'Please fix the highlighted fields.' : (e?.message ?? fallback),
    fields,
  };
}

function Field({
  id,
  label,
  error,
  hint,
  aside,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {aside}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Sign in (email + password), create an account (first/last name, email, phone, store URL,
 * password), reset a forgotten password, or use a one-time email link. Switching between
 * modes is instant (client state; the URL is updated without a navigation). Passwords are
 * handled by Supabase Auth — hashed there, never stored by StoreLens.
 */
export function LoginForm({
  next,
  configured,
  initialError,
  mode,
  onModeChange,
}: {
  next: string;
  configured: boolean;
  initialError: string | null;
  mode: AuthMode;
  onModeChange: (m: AuthMode) => void;
}) {
  const router = useRouter();
  const [v, setV] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    storeUrl: '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ title: string; body: string } | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(
    initialError ? (ERRORS[initialError] ?? 'Something went wrong.') : null,
  );

  if (!configured)
    return (
      <p className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
        {ERRORS['not_configured']}
      </p>
    );

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV((s) => ({ ...s, [k]: e.target.value }));
    if (fields[k]) setFields((f) => ({ ...f, [k]: undefined }));
  };
  const switchTo = (m: AuthMode) => {
    onModeChange(m);
    setError(null);
    setFields({});
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      if (mode === 'signin') {
        const r = await post('/api/auth/password', { email: v.email, password: v.password, next });
        if (!r.ok) return setError(readError(r.data, 'Could not sign in.').message);
        router.replace(typeof r.data.next === 'string' ? r.data.next : next);
        router.refresh();
        return;
      }
      if (mode === 'signup') {
        const r = await post('/api/auth/signup', { ...v, next });
        if (!r.ok) {
          const er = readError(r.data, 'Could not create the account.');
          setFields(er.fields);
          return setError(er.message);
        }
        return setDone({
          title: 'Confirm your email',
          body: `We sent a confirmation link to ${v.email}. Open it to activate your account and start your free trial. Check your spam folder if it hasn’t arrived in a few minutes.`,
        });
      }
      if (mode === 'forgot') {
        const r = await post('/api/auth/reset', { email: v.email });
        if (!r.ok) return setError(readError(r.data, 'Could not send the reset email.').message);
        return setDone({
          title: 'Check your inbox',
          body: `If an account exists for ${v.email}, a password reset link is on its way.`,
        });
      }
      const r = await post('/api/auth/magic-link', { email: v.email, next });
      if (!r.ok) return setError(readError(r.data, 'Could not send the link.').message);
      setDone({
        title: 'Check your inbox',
        body: `We sent a sign-in link to ${v.email}. It may take a minute to arrive.`,
      });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="rounded-2xl border border-primary/40 bg-primary/10 p-5 text-sm">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <MailCheck className="h-4 w-4" aria-hidden />
          </span>
          <h2 className="text-base font-semibold">{done.title}</h2>
        </div>
        <p className="mt-3 text-muted-foreground">{done.body}</p>
        <button
          type="button"
          className="mt-4 text-sm font-medium text-primary underline-offset-2 hover:underline"
          onClick={() => {
            setDone(null);
            switchTo('signin');
          }}
        >
          Back to sign in
        </button>
      </div>
    );

  const isSignup = mode === 'signup';
  const showPassword = mode === 'signin' || isSignup;
  const cta = {
    signin: 'Sign in',
    signup: 'Create account',
    forgot: 'Send reset link',
    link: 'Email me a sign-in link',
  }[mode];
  const inputProps = (k: keyof typeof v) => ({
    id: `auth-${k}`,
    value: v[k],
    onChange: set(k),
    disabled: busy,
    className: INPUT,
    'aria-invalid': fields[k] ? true : undefined,
    'aria-describedby': fields[k] ? `auth-${k}-error` : undefined,
  });

  return (
    <div className="space-y-5">
      {mode === 'signin' || isSignup ? (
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
              onClick={() => switchTo(m)}
              className={cn(
                'rounded-full py-2 font-semibold transition-colors',
                mode === m ? 'btn-glow' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {m === 'signin' ? 'Sign in' : 'Sign up'}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {isSignup ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field id="auth-firstName" label="First name" error={fields.firstName}>
              <input {...inputProps('firstName')} autoComplete="given-name" required />
            </Field>
            <Field id="auth-lastName" label="Last name" error={fields.lastName}>
              <input {...inputProps('lastName')} autoComplete="family-name" required />
            </Field>
          </div>
        ) : null}
        <Field id="auth-email" label="Email" error={fields.email}>
          <input
            {...inputProps('email')}
            type="email"
            required
            autoComplete="email"
            placeholder="you@yourstore.com"
          />
        </Field>
        {isSignup ? (
          <>
            <Field id="auth-phone" label="Phone number" error={fields.phone}>
              <input
                {...inputProps('phone')}
                type="tel"
                required
                autoComplete="tel"
                placeholder="+1 555 123 4567"
              />
            </Field>
            <Field
              id="auth-storeUrl"
              label="Store URL"
              error={fields.storeUrl}
              hint="Your Shopify store’s public address."
            >
              <input
                {...inputProps('storeUrl')}
                type="url"
                inputMode="url"
                required
                autoComplete="url"
                placeholder="yourstore.com"
              />
            </Field>
          </>
        ) : null}
        {showPassword ? (
          <Field
            id="auth-password"
            label="Password"
            error={fields.password}
            hint={isSignup ? 'At least 10 characters, with letters and a number.' : undefined}
            aside={
              mode === 'signin' ? (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => switchTo('forgot')}
                >
                  Forgot password?
                </button>
              ) : null
            }
          >
            <PasswordInput
              {...inputProps('password')}
              required
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
          </Field>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy || !v.email || (showPassword && !v.password)}
          className="btn-glow inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : mode === 'link' ? (
            <Mail className="h-4 w-4" aria-hidden />
          ) : isSignup ? (
            <CheckCircle2 className="h-4 w-4" aria-hidden />
          ) : (
            <KeyRound className="h-4 w-4" aria-hidden />
          )}
          {cta}
        </button>
        {isSignup ? (
          <p className="text-center text-xs text-muted-foreground">
            We’ll email you a link to confirm your address.
          </p>
        ) : null}
      </form>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {mode !== 'link' && !isSignup ? (
          <button type="button" className="hover:text-foreground" onClick={() => switchTo('link')}>
            Use a one-time email link instead
          </button>
        ) : null}
        {mode === 'link' || mode === 'forgot' ? (
          <button
            type="button"
            className="hover:text-foreground"
            onClick={() => switchTo('signin')}
          >
            Back to sign in
          </button>
        ) : null}
      </div>
    </div>
  );
}
