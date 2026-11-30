'use client';

import { Loader2, RefreshCw, Unplug } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Refresh metrics / disconnect a connected store. */
export function ConnectionActions({
  id,
  canDisconnect = true,
}: {
  id: string;
  canDisconnect?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<'sync' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function call(kind: 'sync' | 'remove') {
    if (
      kind === 'remove' &&
      !window.confirm(
        'Disconnect this store? StoreLens will be uninstalled from it and its stored access deleted.',
      )
    )
      return;
    setBusy(kind);
    setError(null);
    const res = await fetch(kind === 'sync' ? `/api/shopify/${id}/sync` : `/api/shopify/${id}`, {
      method: kind === 'sync' ? 'POST' : 'DELETE',
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => ({}))) as
        { error?: { message?: string } } | undefined;
      setError(d?.error?.message ?? 'Something went wrong.');
    }
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => call('sync')}
        disabled={busy !== null}
        className="btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm disabled:opacity-60"
      >
        {busy === 'sync' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        )}
        Refresh
      </button>
      {canDisconnect ? (
        <button
          type="button"
          onClick={() => call('remove')}
          disabled={busy !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:text-destructive disabled:opacity-60"
        >
          <Unplug className="h-3.5 w-3.5" aria-hidden /> Disconnect
        </button>
      ) : null}
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}
