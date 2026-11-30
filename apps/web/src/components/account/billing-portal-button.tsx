'use client';

import { ExternalLink, Loader2 } from 'lucide-react';
import { useState } from 'react';

/** Opens the Stripe customer portal (update card, invoices, cancel or change plan). */
export function BillingPortalButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await fetch('/api/billing/portal', { method: 'POST' });
          const d = (await res.json().catch(() => ({}))) as {
            url?: string;
            error?: { message?: string };
          };
          if (d.url) return window.location.assign(d.url);
          setBusy(false);
          setError(d.error?.message ?? 'Could not open billing.');
        }}
        className="btn-glow inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <ExternalLink className="h-4 w-4" aria-hidden />
        )}
        Manage billing
      </button>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
