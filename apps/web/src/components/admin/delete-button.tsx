'use client';

import { Loader2, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cn } from '@storelens/ui';

/**
 * Permanently delete a report or a user (super admin). Users must be confirmed by typing
 * their email; reports with a simple confirmation.
 */
export function DeleteButton({
  url,
  what,
  confirmText,
  redirectTo,
  label = 'Delete',
  compact = false,
}: {
  url: string;
  /** Shown in the confirmation, e.g. "the report for acme.com". */
  what: string;
  /** When set, the admin must type this exactly to confirm. */
  confirmText?: string;
  redirectTo?: string;
  label?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    const warning = `Permanently delete ${what}? This cannot be undone.`;
    if (confirmText) {
      const typed = window.prompt(`${warning}\n\nType ${confirmText} to confirm:`);
      if (typed?.trim().toLowerCase() !== confirmText.toLowerCase()) return;
    } else if (!window.confirm(warning)) return;
    setBusy(true);
    setError(null);
    const res = await fetch(url, { method: 'DELETE' }).catch(() => null);
    const d = (await res?.json().catch(() => ({}))) as
      { signInRemoved?: boolean; error?: { message?: string } } | undefined;
    setBusy(false);
    if (!res?.ok) {
      setError(d?.error?.message ?? 'Could not delete. Please try again.');
      return;
    }
    if (d?.signInRemoved === false)
      window.alert(
        'The account and its reports were deleted. Its sign-in could not be removed automatically (SUPABASE_SERVICE_ROLE_KEY is not set): delete it in Supabase → Authentication → Users.',
      );
    if (redirectTo) router.push(redirectTo);
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        aria-label={compact ? `Delete ${what}` : undefined}
        className={cn(
          'inline-flex items-center gap-1 rounded-lg text-xs text-destructive hover:bg-destructive/10 disabled:opacity-60',
          compact ? 'h-7 px-1.5' : 'h-9 border border-destructive/40 px-3',
        )}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        )}
        {compact ? null : label}
      </button>
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
