'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PIXEL_FIELDS, type PixelConfig } from '@storelens/shared/shopify-control';

/** Add / remove GA4, Meta, TikTok and Clarity on a connected store (via a Shopify ScriptTag). */
export function PixelsForm({ id, initial }: { id: string; initial: PixelConfig }) {
  const router = useRouter();
  const [v, setV] = useState<Record<string, string>>({
    ga4: initial.ga4 ?? '',
    meta: initial.meta ?? '',
    tiktok: initial.tiktok ?? '',
    clarity: initial.clarity ?? '',
  });
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('saving');
    setError(null);
    setFields({});
    const res = await fetch(`/api/shopify/${id}/pixels`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(v),
    }).catch(() => null);
    if (res?.ok) {
      setState('saved');
      router.refresh();
      setTimeout(() => setState('idle'), 2000);
      return;
    }
    const d = (await res?.json().catch(() => ({}))) as
      | { error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } } }
      | undefined;
    const fe = d?.error?.details?.fieldErrors ?? {};
    setFields(Object.fromEntries(Object.entries(fe).map(([k, a]) => [k, a[0] ?? ''])));
    setError(d?.error?.message ?? 'Could not save the pixels.');
    setState('idle');
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {PIXEL_FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`px-${f.key}`} className="mb-1.5 block text-sm font-medium">
              {f.label}
            </label>
            <input
              id={`px-${f.key}`}
              value={v[f.key] ?? ''}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              placeholder={f.placeholder}
              aria-invalid={Boolean(fields[f.key])}
              className="h-11 w-full rounded-xl border border-input bg-background/60 px-3.5 font-mono text-base pointer-fine:text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15 aria-[invalid=true]:border-destructive"
            />
            <p
              className={`mt-1 text-xs ${fields[f.key] ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {fields[f.key] || f.help}
            </p>
          </div>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={state === 'saving'}
        className="btn-glow inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
      >
        {state === 'saving' ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : state === 'saved' ? (
          <CheckCircle2 className="h-4 w-4" aria-hidden />
        ) : null}
        {state === 'saved' ? 'Saved' : 'Save pixels'}
      </button>
    </form>
  );
}
