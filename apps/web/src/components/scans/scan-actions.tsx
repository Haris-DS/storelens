'use client';

import { Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { runScan } from './scan-form';

/** Rescan a store (new scan, compared with this one) or stop tracking it. */
export function ScanActions({
  id,
  origin,
  redirectOnDelete,
}: {
  id: string;
  origin: string;
  redirectOnDelete?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<'scan' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function rescan() {
    setBusy('scan');
    setError(null);
    const r = await runScan(origin);
    setBusy(null);
    if (r.id) router.push(`/account/scans/${r.id}`);
    else setError(r.error ?? null);
  }

  async function remove() {
    if (!window.confirm('Stop tracking this store? All its scans will be deleted.')) return;
    setBusy('delete');
    setError(null);
    const res = await fetch(`/api/scans/${id}?all=1`, { method: 'DELETE' }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      setError('Could not delete. Please try again.');
      return;
    }
    if (redirectOnDelete) router.push(redirectOnDelete);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={rescan}
        disabled={busy !== null}
        className="btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm disabled:opacity-60"
      >
        {busy === 'scan' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        )}
        {busy === 'scan' ? 'Scanning…' : 'Rescan'}
      </button>
      <button
        type="button"
        onClick={remove}
        disabled={busy !== null}
        aria-label="Stop tracking this store"
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:text-destructive disabled:opacity-60"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
      {error ? (
        <p role="alert" className="w-full text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
