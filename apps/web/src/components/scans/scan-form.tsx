'use client';

import { Binoculars, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

/** Start a scan of any Shopify store's public catalogue (also used for "Rescan"). */
export async function runScan(url: string): Promise<{ id?: string; error?: string }> {
  const res = await fetch('/api/scans', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  }).catch(() => null);
  const d = (await res?.json().catch(() => ({}))) as
    { id?: string; error?: { message?: string } } | undefined;
  if (res?.ok && d?.id) return { id: d.id };
  return { error: d?.error?.message ?? 'The scan failed. Please try again.' };
}

export function ScanForm() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await runScan(url);
    setBusy(false);
    if (r.id) {
      router.push(`/account/scans/${r.id}`);
      return;
    }
    setError(r.error ?? null);
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="scan-url" className="sr-only">
          Store address
        </label>
        <input
          id="scan-url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="competitor-store.com"
          autoComplete="off"
          className="h-11 w-full rounded-xl border border-input bg-background/60 px-3.5 text-base pointer-fine:text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15"
        />
        <button
          type="submit"
          disabled={busy || url.trim().length < 3}
          className="btn-glow inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Binoculars className="h-4 w-4" aria-hidden />
          )}
          {busy ? 'Scanning…' : 'Scan store'}
        </button>
      </div>
      {busy ? (
        <p className="text-xs text-muted-foreground">
          Reading the product catalogue. Large stores take up to a minute.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
