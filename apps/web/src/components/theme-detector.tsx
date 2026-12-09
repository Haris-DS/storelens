'use client';

import { AuditLink } from '@/components/audit-link';
import { ArrowRight, CheckCircle2, Globe, Loader2, Paintbrush, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface Result {
  domain: string;
  isShopify: boolean;
  shop: string | null;
  passwordProtected: boolean;
  theme: {
    theme: string;
    label: string | null;
    version: string | null;
    themeStoreId: number | null;
    themeId: number | null;
    role: string | null;
    renamed: boolean;
    custom: boolean;
  } | null;
}

/** Free Shopify theme detector: enter a store URL, see the theme it runs. */
export function ThemeDetector() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await fetch('/api/tools/theme-detect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    }).catch(() => null);
    setBusy(false);
    if (!res) return setError('Network error. Please try again.');
    const d = (await res.json().catch(() => ({}))) as Result & { error?: { message?: string } };
    if (!res.ok) return setError(d.error?.message ?? 'Could not check that store.');
    setResult(d);
  }

  const t = result?.theme;
  return (
    <div>
      <form onSubmit={submit} className="glass rim flex flex-col gap-2 rounded-3xl p-3 sm:flex-row">
        <label htmlFor="td-url" className="sr-only">
          Store URL
        </label>
        <div className="flex flex-1 items-center gap-2 rounded-2xl border border-transparent bg-background/60 px-4 transition-colors focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15">
          <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            id="td-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="any-store.com"
            inputMode="url"
            autoComplete="url"
            className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground/70"
          />
        </div>
        <button
          type="submit"
          disabled={busy || url.trim().length < 3}
          className="btn-glow inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-6 text-sm font-semibold disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Paintbrush className="h-4 w-4" aria-hidden />
          )}
          Detect theme
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-4 text-center text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="glass mt-6 rounded-3xl p-6 text-left" aria-live="polite">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {result.domain}
          </div>
          {!result.isShopify ? (
            <div className="mt-3 flex items-start gap-3">
              <XCircle className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Not a Shopify store</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  We found no Shopify storefront on this address.
                </p>
              </div>
            </div>
          ) : !t ? (
            <div className="mt-3">
              <h2 className="text-2xl font-bold tracking-tight">Shopify store, theme hidden</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {result.passwordProtected
                  ? 'The store is password-protected, so its theme isn’t visible yet.'
                  : 'This store doesn’t publish its theme details (often a headless or custom storefront).'}
              </p>
            </div>
          ) : (
            <>
              <div className="mt-3 flex items-start gap-3">
                <CheckCircle2 className="mt-1.5 h-6 w-6 shrink-0 text-primary" aria-hidden />
                <div>
                  <h2 className="text-4xl font-bold tracking-tight">
                    {t.theme}
                    {t.version ? (
                      <span className="ml-2 align-middle text-base font-medium text-muted-foreground">
                        v{t.version}
                      </span>
                    ) : null}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t.themeStoreId
                      ? `Shopify Theme Store theme (ID ${t.themeStoreId}).`
                      : 'Custom-built or third-party theme (not installed from the Shopify Theme Store).'}
                  </p>
                </div>
              </div>
              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-2xl border border-border/70 p-3">
                  <dt className="text-xs text-muted-foreground">Store’s label for it</dt>
                  <dd className="mt-0.5 font-medium">{t.label ?? '—'}</dd>
                </div>
                <div className="rounded-2xl border border-border/70 p-3">
                  <dt className="text-xs text-muted-foreground">Version</dt>
                  <dd className="mt-0.5 font-medium">{t.version ?? 'Not published'}</dd>
                </div>
                <div className="rounded-2xl border border-border/70 p-3">
                  <dt className="text-xs text-muted-foreground">Theme Store ID</dt>
                  <dd className="mt-0.5 font-medium">{t.themeStoreId ?? '—'}</dd>
                </div>
              </dl>
              {t.renamed ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  The merchant renamed the theme to “{t.label}”; it is built on {t.theme}.
                </p>
              ) : null}
            </>
          )}
          {result.isShopify ? (
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border/70 pt-5">
              <p className="text-sm text-muted-foreground">
                Want to know what this theme setup costs in conversions?
              </p>
              <AuditLink className="btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold">
                Run a free audit <ArrowRight className="h-4 w-4" aria-hidden />
              </AuditLink>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
