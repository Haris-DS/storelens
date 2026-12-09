'use client';

import { KeyRound, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { cn } from '@storelens/ui';

type Mode = 'client' | 'token';

const input =
  'h-11 w-full rounded-xl border border-input bg-background/60 px-3.5 text-base pointer-fine:text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15';

/**
 * Connect a store with the merchant's own Shopify app: Client ID + secret from the Dev
 * Dashboard (apps created since 2026) or an Admin API access token from an older custom app.
 * Credentials go straight to our API over HTTPS, are verified with Shopify and stored encrypted.
 */
export function ConnectAppForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('client');
  const [shop, setShop] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready =
    shop.trim().length > 2 &&
    (mode === 'client' ? clientId.trim() && clientSecret.trim() : token.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body =
      mode === 'client'
        ? { shop, clientId: clientId.trim(), clientSecret: clientSecret.trim() }
        : { shop, token: token.trim() };
    const res = await fetch('/api/shopify/connect-token', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    const d = (await res?.json().catch(() => ({}))) as
      { id?: string; error?: { message?: string } } | undefined;
    setBusy(false);
    if (res?.ok && d?.id) {
      setClientSecret('');
      setToken('');
      router.push(`/account/shopify/${d.id}`);
      router.refresh();
      return;
    }
    setError(d?.error?.message ?? 'Could not connect the store. Please try again.');
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div role="tablist" aria-label="Connection method" className="flex flex-wrap gap-1.5">
        {(
          [
            ['client', 'Client ID + secret (new apps)'],
            ['token', 'Access token (older custom apps)'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs',
              mode === m
                ? 'border-primary bg-primary/10 font-semibold'
                : 'border-border text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
        {mode === 'client' ? (
          <>
            <li>
              In Shopify admin open <b>Settings → Apps → Develop apps</b> and choose{' '}
              <b>Build apps in Dev Dashboard</b> (or go to dev.shopify.com).
            </li>
            <li>
              Create an app called <b>StoreLens</b>. Under <b>Access scopes</b> add{' '}
              <code>read_orders</code>, <code>read_products</code> and (optional, for returning
              customers) <code>read_customers</code>. Release the version.
            </li>
            <li>
              <b>Install</b> the app on your store.
            </li>
            <li>
              Open the app’s <b>Settings</b> and copy the <b>Client ID</b> and <b>Client secret</b>{' '}
              into the fields below.
            </li>
          </>
        ) : (
          <>
            <li>
              Shopify admin → <b>Settings → Apps → Develop apps</b> → your existing custom app.
            </li>
            <li>
              Make sure Admin API access includes <code>read_orders</code> (and optionally{' '}
              <code>read_products</code>, <code>read_customers</code>).
            </li>
            <li>
              Copy the <b>Admin API access token</b> (starts with <code>shpat_</code>).
            </li>
          </>
        )}
      </ol>

      <div className="space-y-3">
        <div>
          <label htmlFor="app-shop" className="block text-sm font-medium">
            Store address
          </label>
          <input
            id="app-shop"
            value={shop}
            onChange={(e) => setShop(e.target.value)}
            placeholder="your-store.myshopify.com"
            autoComplete="off"
            className={cn(input, 'mt-1')}
          />
        </div>
        {mode === 'client' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="app-client-id" className="block text-sm font-medium">
                Client ID
              </label>
              <input
                id="app-client-id"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className={cn(input, 'mt-1 font-mono')}
              />
            </div>
            <div>
              <label htmlFor="app-client-secret" className="block text-sm font-medium">
                Client secret
              </label>
              <input
                id="app-client-secret"
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className={cn(input, 'mt-1 font-mono')}
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="app-token" className="block text-sm font-medium">
              Admin API access token
            </label>
            <input
              id="app-token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="shpat_…"
              autoComplete="off"
              spellCheck={false}
              className={cn(input, 'mt-1 font-mono')}
            />
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={busy || !ready}
        className="btn-glow inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <KeyRound className="h-4 w-4" aria-hidden />
        )}
        Connect and analyse my store
      </button>
      <p className="text-xs text-muted-foreground">
        We check the credentials with Shopify, store them encrypted and only read data. Delete the
        app in Shopify (or disconnect here) to revoke access at any time.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
