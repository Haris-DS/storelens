'use client';

import { Turnstile } from '@marsidev/react-turnstile';
import { ArrowRight, Globe, Loader2, MapPin } from 'lucide-react';
import { MARKET_REGIONS } from '@storelens/analytics/markets';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { InvalidStoreUrlError, normalizeStoreUrl } from '@storelens/shared';
import { cn } from '@storelens/ui';

interface Props {
  siteKey: string | undefined;
  /** Compact variant for the dashboard. */
  compact?: boolean;
  /** Visual size of the hero input. */
  size?: 'lg' | 'md';
  className?: string;
}

/**
 * Client-side check using the same normalizer as the server, so any link the server accepts
 * (homepage, product, collection or other page, with tracking parameters) is accepted here too.
 */
export function validateStoreInput(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Enter a website address, like yourstore.com';
  if (/\s/.test(v)) return 'Website addresses cannot contain spaces.';
  try {
    normalizeStoreUrl(v);
    return null;
  } catch (error) {
    if (error instanceof InvalidStoreUrlError) return error.message;
    return 'That does not look like a website address. Try yourstore.com';
  }
}

/**
 * URL → POST /api/audits → live scan page.
 *
 * Bot protection: Cloudflare Turnstile runs invisibly ("interaction-only"): it verifies in the
 * background and only shows itself if a visitor must solve a challenge. The token is still
 * required and verified server-side before any crawl. Without a site key (local dev) a bypass
 * token is sent, which the server accepts only outside production.
 */
export function AuditForm({ siteKey, compact = false, size = 'lg', className }: Props) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  // Target market: shoppers in each region pay, trust and buy differently, so the advice
  // (payments, delivery, trust signals) follows the market the merchant sells to.
  const [market, setMarket] = useState('');
  const [touched, setTouched] = useState(false);
  const tokenRef = useRef<string | null>(siteKey ? null : 'dev-bypass');
  const [phase, setPhase] = useState<'idle' | 'verifying' | 'submitting'>('idle');
  const [error, setError] = useState<string | null>(null);

  const inputError = touched ? validateStoreInput(url) : null;
  const marketError = touched && !market ? 'Choose the market you mainly sell to.' : null;
  const busy = phase !== 'idle';

  /** The invisible check usually finishes before the visitor clicks; wait briefly if not. */
  async function waitForToken(ms: number): Promise<string | null> {
    const start = Date.now();
    while (!tokenRef.current && Date.now() - start < ms) {
      await new Promise((r) => setTimeout(r, 150));
    }
    return tokenRef.current;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (validateStoreInput(url) || !market) return;
    setPhase('verifying');
    const token = await waitForToken(8_000);
    if (!token) {
      setPhase('idle');
      setError('We could not verify your browser. Please complete the check below and try again.');
      return;
    }
    setPhase('submitting');
    try {
      const res = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), turnstileToken: token, targetMarket: market }),
      });
      const data = (await res.json()) as { auditId?: string; error?: { message: string } };
      if (!res.ok || !data.auditId) {
        setError(data.error?.message ?? 'Something went wrong. Please try again.');
        setPhase('idle');
        return;
      }
      router.push(`/audits/${data.auditId}`);
    } catch {
      setError('Network error. Please check your connection and try again.');
      setPhase('idle');
    }
  }

  const large = size === 'lg' && !compact;

  return (
    <form onSubmit={onSubmit} className={cn('w-full', className)} noValidate>
      <div
        className={cn(
          'group flex flex-col gap-2 rounded-2xl border bg-card p-1.5 shadow-elevated transition-colors sm:flex-row sm:items-center',
          inputError || error || marketError
            ? 'border-destructive/60'
            : 'border-border focus-within:border-primary/60',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3">
          <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <label htmlFor="store-url" className="sr-only">
            Store or page URL
          </label>
          <input
            id="store-url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://yourstore.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={() => url && setTouched(true)}
            aria-invalid={Boolean(inputError)}
            aria-describedby={inputError || error ? 'store-url-error' : undefined}
            disabled={busy}
            className={cn(
              'w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground/70 disabled:opacity-60',
              large ? 'h-12' : 'h-10',
            )}
          />
        </div>
        <div
          className={cn(
            'flex items-center gap-2 border-t border-border px-3 sm:border-l sm:border-t-0',
            marketError && 'text-destructive',
          )}
        >
          <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <label htmlFor="store-market" className="sr-only">
            Your main market
          </label>
          <select
            id="store-market"
            name="market"
            required
            value={market}
            onChange={(e) => setMarket(e.target.value)}
            disabled={busy}
            aria-invalid={Boolean(marketError)}
            className={cn(
              'w-full min-w-0 bg-transparent text-sm outline-none sm:w-44 [&>optgroup]:bg-card [&>option]:bg-card',
              large ? 'h-12' : 'h-10',
              !market && 'text-muted-foreground',
            )}
          >
            <option value="">Where do you sell?</option>
            {MARKET_REGIONS.map((r) => (
              <optgroup key={r.region} label={r.region}>
                {r.markets.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={busy}
          className={cn(
            'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[transform,background-color] hover:bg-primary/90 active:scale-[0.98] disabled:opacity-80',
            large ? 'h-12' : 'h-10',
          )}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {phase === 'verifying'
            ? 'Verifying…'
            : phase === 'submitting'
              ? 'Starting audit…'
              : 'Run free audit'}
          {!busy ? <ArrowRight className="h-4 w-4" aria-hidden /> : null}
        </button>
      </div>

      {inputError || error || marketError ? (
        <p id="store-url-error" role="alert" className="mt-2 px-1 text-sm text-destructive">
          {error ?? inputError ?? marketError}
        </p>
      ) : null}

      {siteKey ? (
        // Invisible unless Cloudflare decides a visitor must interact; then it appears here.
        <div className="mt-2 empty:hidden [&_iframe]:max-w-full">
          <Turnstile
            siteKey={siteKey}
            onSuccess={(t) => {
              tokenRef.current = t;
            }}
            onExpire={() => {
              tokenRef.current = null;
            }}
            onError={() => {
              tokenRef.current = null;
            }}
            options={{ appearance: 'interaction-only', size: 'flexible', theme: 'auto' }}
          />
        </div>
      ) : null}

      {!compact ? (
        <p className="mt-3 px-1 text-xs text-muted-foreground">
          Free · no signup · about 2 minutes · we only read public pages
        </p>
      ) : null}
    </form>
  );
}
