'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { UPLIFT_METRICS, UpliftRangeSchema, type UpliftRange } from '@storelens/shared';
import { Button } from '@storelens/ui';

/** Admin override form for one check's uplift range (percent inputs, source required). */
export function UpliftEditor({
  checkId,
  initial,
}: {
  checkId: string;
  initial: UpliftRange | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<UpliftRange['metric']>(initial?.metric ?? 'conversion_rate');
  const [low, setLow] = useState(initial ? String(initial.low * 100) : '');
  const [high, setHigh] = useState(initial ? String(initial.high * 100) : '');
  const [url, setUrl] = useState(initial?.source.url ?? '');
  const [note, setNote] = useState(initial?.source.note ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(body: { uplift: UpliftRange | null }) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/checks/${checkId}/uplift`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('Save failed.');
      setMessage(body.uplift ? 'Override saved.' : 'Override cleared.');
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = UpliftRangeSchema.safeParse({
      metric,
      low: Number(low) / 100,
      high: Number(high) / 100,
      source: { url, note },
    });
    if (!parsed.success) {
      setMessage('Low ≤ high (as %), a valid source URL and a note are required.');
      return;
    }
    void send({ uplift: parsed.data });
  }

  const field =
    'rounded-md border border-input bg-background px-2 py-1 text-base pointer-fine:text-sm';

  return (
    <div className="w-full sm:w-auto">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">
          Override:{' '}
          {initial ? `${initial.low * 100}–${initial.high * 100}% ${initial.metric}` : 'none'}
        </span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="underline underline-offset-2"
        >
          {open ? 'Close' : 'Edit'}
        </button>
      </div>
      {open ? (
        <form onSubmit={submit} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as UpliftRange['metric'])}
            className={field}
          >
            {UPLIFT_METRICS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              value={low}
              onChange={(e) => setLow(e.target.value)}
              placeholder="low %"
              inputMode="decimal"
              className={`${field} w-full`}
            />
            <input
              value={high}
              onChange={(e) => setHigh(e.target.value)}
              placeholder="high %"
              inputMode="decimal"
              className={`${field} w-full`}
            />
          </div>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://source"
            className={`${field} sm:col-span-2`}
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Who measured what, and how this range was derived"
            className={`${field} sm:col-span-2`}
          />
          <div className="flex items-center gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>
              Save override
            </Button>
            {initial ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void send({ uplift: null })}
              >
                Clear
              </Button>
            ) : null}
            <span role="status" className="text-xs text-muted-foreground">
              {message}
            </span>
          </div>
        </form>
      ) : null}
    </div>
  );
}
