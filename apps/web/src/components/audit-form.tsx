'use client';

import { Turnstile } from '@marsidev/react-turnstile';
import { ArrowRight, Globe, Loader2, MapPin, Plus, X } from 'lucide-react';
import { ALL_MARKETS, MARKET_REGIONS, POPULAR_MARKET_CODES } from '@storelens/analytics/markets';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { InvalidStoreUrlError, normalizeStoreUrl } from '@storelens/shared';
import { cn } from '@storelens/ui';

/** Display name for any market code (researched playbook name first, e.g. "Nordics …"). */
function marketName(code: string): string {
  return (
    MARKET_REGIONS.flatMap((r) => r.markets).find((m) => m.code === code)?.name ??
    ALL_MARKETS.find((m) => m.code === code)?.name ??
    code
  );
}

/** Countries A–Z that are not already in the "popular" groups. */
const OTHER_MARKETS = ALL_MARKETS.filter((m) => !POPULAR_MARKET_CODES.includes(m.code));

/** Popular markets by region, then every other country A–Z, minus the codes in `exclude`. */
function MarketOptions({ exclude = [] }: { exclude?: string[] }) {
  return (
    <>
      {MARKET_REGIONS.map((r) => {
        const markets = r.markets.filter((m) => !exclude.includes(m.code));
        return markets.length > 0 ? (
          <optgroup key={r.region} label={r.region}>
            {markets.map((m) => (
              <option key={m.code} value={m.code}>
                {m.name}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
      <optgroup label="All countries (A–Z)">
        {OTHER_MARKETS.filter((m) => !exclude.includes(m.code)).map((m) => (
          <option key={m.code} value={m.code}>
            {m.name}
          </option>
        ))}
      </optgroup>
    </>
  );
}

/** The invisible bot check usually finishes before the visitor clicks; wait briefly if not. */
async function waitForToken(
  ref: { readonly current: string | null },
  ms: number,
): Promise<string | null> {
  const start = Date.now();
  while (!ref.current && Date.now() - start < ms) {
    await new Promise((r) => setTimeout(r, 150));
  }
  return ref.current;
}

/** Matches the API limit (main market + up to 5 more). */
const MAX_EXTRA_MARKETS = 5;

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
  // Other countries the store sells to or split-tests in; each gets its own report section.
  const [extraMarkets, setExtraMarkets] = useState<string[]>([]);
  const [showMarkets, setShowMarkets] = useState(false);
  // Optional split of sales/traffic per country (percent), as the merchant knows it.
  const [shares, setShares] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState(false);
  const tokenRef = useRef<string | null>(siteKey ? null : 'dev-bypass');
  const [phase, setPhase] = useState<'idle' | 'verifying' | 'submitting'>('idle');
  const [error, setError] = useState<string | null>(null);

  const inputError = touched ? validateStoreInput(url) : null;
  const marketError = touched && !market ? 'Choose the market you mainly sell to.' : null;
  const shareMarkets = market ? [market, ...extraMarkets.filter((m) => m !== market)] : [];
  const shareValues = shareMarkets
    .map((code) => [code, Number.parseFloat(shares[code] ?? '')] as const)
    .filter(([, v]) => Number.isFinite(v) && v > 0);
  const shareTotal = Math.round(shareValues.reduce((sum, [, v]) => sum + v, 0) * 10) / 10;
  const shareError =
    shareTotal > 100 ? `The shares add up to ${shareTotal}%; they can be at most 100%.` : null;
  const busy = phase !== 'idle';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (validateStoreInput(url) || !market || shareError) return;
    setPhase('verifying');
    const token = await waitForToken(tokenRef, 8_000);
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
        body: JSON.stringify({
          url: url.trim(),
          turnstileToken: token,
          targetMarket: market,
          additionalMarkets: extraMarkets.filter((m) => m !== market),
          ...(shareValues.length > 0 ? { marketShares: Object.fromEntries(shareValues) } : {}),
        }),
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
              'w-full min-w-0 bg-transparent text-base outline-none sm:w-44 pointer-fine:text-sm [&>optgroup]:bg-card [&>option]:bg-card',
              large ? 'h-12' : 'h-10',
              !market && 'text-muted-foreground',
            )}
          >
            <option value="">Where do you sell?</option>
            <MarketOptions />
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

      {!compact ? (
        <div className="mt-2 px-1">
          {!showMarkets ? (
            <button
              type="button"
              onClick={() => setShowMarkets(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Also sell or split-test in other countries?
            </button>
          ) : (
            <fieldset className="min-w-0 rounded-xl border border-border bg-card/60 p-3">
              <legend className="px-1 text-xs font-medium text-muted-foreground">
                Other countries (up to {MAX_EXTRA_MARKETS}, any country) · each gets its own report
                section
              </legend>
              <div className="flex flex-wrap items-center gap-1.5">
                {extraMarkets
                  .filter((c) => c !== market)
                  .map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary/10 py-1 pl-2.5 pr-1 text-xs"
                    >
                      {marketName(code)}
                      <button
                        type="button"
                        onClick={() => setExtraMarkets((prev) => prev.filter((c) => c !== code))}
                        disabled={busy}
                        aria-label={`Remove ${marketName(code)}`}
                        className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </span>
                  ))}
                {extraMarkets.length < MAX_EXTRA_MARKETS ? (
                  <select
                    aria-label="Add a country"
                    value=""
                    disabled={busy}
                    onChange={(e) => {
                      const code = e.target.value;
                      if (code)
                        setExtraMarkets((prev) => (prev.includes(code) ? prev : [...prev, code]));
                    }}
                    className="h-8 min-w-0 max-w-full rounded-full border border-dashed border-border bg-transparent px-2 text-base text-muted-foreground outline-none hover:text-foreground focus-visible:border-primary pointer-fine:h-7 pointer-fine:text-xs [&>optgroup]:bg-card [&>option]:bg-card"
                  >
                    <option value="">+ Add a country…</option>
                    <MarketOptions exclude={[market, ...extraMarkets]} />
                  </select>
                ) : null}
              </div>
              {extraMarkets.length > 0 && market ? (
                <div className="mt-3 border-t border-border pt-3">
                  <p className="mb-2 text-xs text-muted-foreground">
                    Optional: share of sales per country. We rank the advice by it, so the biggest
                    markets come first.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {shareMarkets.map((code) => {
                      const name = marketName(code);
                      return (
                        <label
                          key={code}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-xs"
                        >
                          <span className="text-muted-foreground">{name}</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={100}
                            step="0.5"
                            placeholder="—"
                            value={shares[code] ?? ''}
                            onChange={(e) => setShares((p) => ({ ...p, [code]: e.target.value }))}
                            disabled={busy}
                            aria-label={`${name} share of sales in percent`}
                            className="w-12 bg-transparent text-right text-foreground outline-none"
                          />
                          <span className="text-muted-foreground">%</span>
                        </label>
                      );
                    })}
                  </div>
                  {shareValues.length > 0 ? (
                    <p
                      className={cn(
                        'mt-2 text-xs',
                        shareError ? 'text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {shareError ??
                        `Total ${shareTotal}%${shareTotal < 100 ? ` · the other ${Math.round((100 - shareTotal) * 10) / 10}% is treated as other countries` : ''}`}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          )}
        </div>
      ) : null}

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
