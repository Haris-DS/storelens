'use client';

import { Loader2, Plug } from 'lucide-react';
import { useState, type FormEvent } from 'react';

/** Start the Shopify OAuth install for a *.myshopify.com store. */
export function ConnectShopifyForm() {
  const [shop, setShop] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/shopify/connect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ shop }),
    }).catch(() => null);
    const d = (await res?.json().catch(() => ({}))) as
      { url?: string; error?: { message?: string } } | undefined;
    if (res?.ok && d?.url) return window.location.assign(d.url);
    setBusy(false);
    setError(d?.error?.message ?? 'Could not start the connection.');
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="shop" className="block text-sm font-medium">
        Your Shopify store address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="shop"
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          placeholder="your-store.myshopify.com"
          className="h-11 flex-1 rounded-xl border border-input bg-background/60 px-3.5 text-base pointer-fine:text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15"
        />
        <button
          type="submit"
          disabled={busy || shop.trim().length < 2}
          className="btn-glow inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Plug className="h-4 w-4" aria-hidden />
          )}
          Connect Shopify
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Find it in Shopify admin → Settings → Domains (it ends in .myshopify.com). You’ll approve
        read-only access on Shopify.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
