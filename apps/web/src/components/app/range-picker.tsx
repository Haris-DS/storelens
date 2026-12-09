'use client';

import { useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { RANGE_PRESETS, type DateRange, type RangePreset } from '@storelens/analytics';
import { Spinner, cn } from '@storelens/ui';

/**
 * Date-range picker + compare toggle. State lives in the URL (`range` or `start`/`end`,
 * `compare=0`) so dashboards are shareable and the server renders the right period.
 */
export function RangePicker({
  preset,
  range,
  compare,
  showCompare = true,
}: {
  preset: RangePreset | 'custom';
  range: DateRange;
  compare: boolean;
  showCompare?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [customOpen, setCustomOpen] = useState(preset === 'custom');
  const [start, setStart] = useState(range.start);
  const [end, setEnd] = useState(range.end);

  function navigate(update: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params.toString());
    update(next);
    startTransition(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  const btn = (active: boolean) =>
    cn(
      'rounded-md px-3 py-1.5 text-sm transition-colors',
      active
        ? 'bg-card font-medium text-foreground shadow-sm'
        : 'text-muted-foreground hover:text-foreground',
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg bg-muted p-1" role="group" aria-label="Date range">
        {(Object.keys(RANGE_PRESETS) as RangePreset[]).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={preset === p}
            className={btn(preset === p)}
            onClick={() => {
              setCustomOpen(false);
              navigate((n) => {
                n.set('range', p);
                n.delete('start');
                n.delete('end');
              });
            }}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={preset === 'custom'}
          aria-expanded={customOpen}
          className={btn(preset === 'custom')}
          onClick={() => setCustomOpen((o) => !o)}
        >
          Custom
        </button>
      </div>

      {customOpen ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            navigate((n) => {
              n.delete('range');
              n.set('start', start);
              n.set('end', end);
            });
          }}
        >
          <label className="sr-only" htmlFor="range-start">
            Start date
          </label>
          <input
            id="range-start"
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-base pointer-fine:text-sm"
          />
          <span className="text-sm text-muted-foreground">to</span>
          <label className="sr-only" htmlFor="range-end">
            End date
          </label>
          <input
            id="range-end"
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-base pointer-fine:text-sm"
          />
          <button
            type="submit"
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            Apply
          </button>
        </form>
      ) : null}

      {showCompare ? (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) =>
              navigate((n) => (e.target.checked ? n.delete('compare') : n.set('compare', '0')))
            }
            className="h-4 w-4 accent-[var(--primary)]"
          />
          Compare to previous period
        </label>
      ) : null}

      {pending ? <Spinner className="text-muted-foreground" /> : null}
    </div>
  );
}
