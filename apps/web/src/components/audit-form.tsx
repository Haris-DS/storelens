'use client';

import { Turnstile } from '@marsidev/react-turnstile';
import { ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Input, Spinner } from '@storelens/ui';

interface Props {
  siteKey: string | undefined;
  /** Compact variant for the header/dashboard. */
  compact?: boolean;
}

/**
 * Landing form: URL → POST /api/audits → progress page. Turnstile renders only when a site
 * key is configured; otherwise a bypass token is sent, which the server accepts only outside
 * production without a secret.
 */
export function AuditForm({ siteKey, compact = false }: Props) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState<string | null>(siteKey ? null : 'dev-bypass');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Please wait for the verification to finish.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url, turnstileToken: token }),
      });
      const data = (await res.json()) as { auditId?: string; error?: { message: string } };
      if (!res.ok || !data.auditId) {
        setError(data.error?.message ?? 'Something went wrong. Please try again.');
        setSubmitting(false);
        return;
      }
      router.push(`/audits/${data.auditId}`);
    } catch {
      setError('Network error. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="w-full" noValidate>
      <div className={compact ? 'flex gap-2' : 'flex flex-col gap-2 sm:flex-row'}>
        <label htmlFor="store-url" className="sr-only">
          Your store URL
        </label>
        <Input
          id="store-url"
          name="url"
          type="url"
          inputMode="url"
          autoComplete="url"
          placeholder="yourstore.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          className={compact ? '' : 'h-12 text-base'}
          disabled={submitting}
        />
        <Button
          type="submit"
          size={compact ? 'default' : 'lg'}
          disabled={submitting || url.trim().length < 4}
          className="shrink-0"
        >
          {submitting ? <Spinner /> : null}
          {submitting ? 'Starting…' : 'Audit my store'}
          {!submitting && <ArrowRight className="h-4 w-4" />}
        </Button>
      </div>
      {siteKey ? (
        <div className="mt-3">
          <Turnstile
            siteKey={siteKey}
            onSuccess={setToken}
            onExpire={() => setToken(null)}
            onError={() => setToken(null)}
            options={{ size: 'flexible', theme: 'auto' }}
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {!compact && (
        <p className="mt-3 text-xs text-muted-foreground">
          Free · no signup to start · takes about 2 minutes. We only read public pages of your
          store.
        </p>
      )}
    </form>
  );
}
