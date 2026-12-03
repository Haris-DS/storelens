'use client';

import { Check, Loader2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Approve or reject a sign-up that is waiting for approval. */
export function ApprovalButtons({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'active' | 'rejected' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(status: 'active' | 'rejected') {
    if (status === 'rejected' && !window.confirm(`Reject the sign-up from ${email}?`)) return;
    setBusy(status);
    setError(null);
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => ({}))) as
        { error?: { message?: string } } | undefined;
      setError(d?.error?.message ?? 'Could not save. Please try again.');
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => decide('active')}
        disabled={busy !== null}
        className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        {busy === 'active' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <Check className="h-3.5 w-3.5" aria-hidden />
        )}
        Approve
      </button>
      <button
        type="button"
        onClick={() => decide('rejected')}
        disabled={busy !== null}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-3 text-xs hover:border-destructive hover:text-destructive disabled:opacity-60"
      >
        {busy === 'rejected' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <X className="h-3.5 w-3.5" aria-hidden />
        )}
        Reject
      </button>
      {error ? (
        <p role="alert" className="w-full text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
