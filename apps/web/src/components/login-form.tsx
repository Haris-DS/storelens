'use client';

import { Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Input } from '@storelens/ui';

const ERRORS: Record<string, string> = {
  link_invalid: 'That sign-in link is invalid or has expired. Request a new one below.',
  not_configured: 'Sign-in is not configured on this deployment yet.',
  oauth_failed: 'Google sign-in failed. Please try again or use email.',
};

export function LoginForm({
  next,
  configured,
  initialError,
}: {
  next: string;
  configured: boolean;
  initialError: string | null;
}) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(
    initialError ? (ERRORS[initialError] ?? 'Something went wrong.') : null,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('sending');
    setMessage(null);
    const res = await fetch('/api/auth/magic-link', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, next }),
    });
    if (res.ok) setState('sent');
    else {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setMessage(data.error?.message ?? 'Could not send the link.');
      setState('error');
    }
  }

  if (!configured)
    return (
      <p className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
        {ERRORS['not_configured']}
      </p>
    );

  if (state === 'sent') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-success/40 bg-success/10 p-4 text-sm">
        <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Check <strong>{email}</strong> for your sign-in link. It may take a minute.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-2">
        <label htmlFor="login-email" className="text-sm font-medium">
          Email address
        </label>
        <Input
          id="login-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourstore.com"
          disabled={state === 'sending'}
        />
        <Button type="submit" className="w-full" disabled={state === 'sending' || !email}>
          {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
        </Button>
      </form>
      <div className="relative text-center text-xs text-muted-foreground">
        <span className="bg-background px-2">or</span>
        <div className="absolute inset-x-0 top-1/2 -z-10 border-t border-border" />
      </div>
      <a
        href={`/auth/google?next=${encodeURIComponent(next)}`}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium hover:bg-muted"
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.8 6C12.3 13.5 17.7 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.5 24.5c0-1.6-.1-2.8-.4-4H24v7.6h12.8c-.3 2.1-1.7 5.3-4.8 7.4l7.4 5.7c4.4-4.1 7.1-10 7.1-16.7z"
          />
          <path
            fill="#FBBC05"
            d="M10.4 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.8-6z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2 1.4-4.7 2.4-8.5 2.4-6.3 0-11.7-4-13.6-9.8l-7.8 6C6.5 42.6 14.6 48 24 48z"
          />
        </svg>
        Continue with Google
      </a>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
