'use client';

import { useState } from 'react';
import type { ProgressState } from '@storelens/shared';
import { cn } from '@storelens/ui';

const OPTIONS: Array<{ state: ProgressState; label: string }> = [
  { state: 'todo', label: 'To do' },
  { state: 'in_progress', label: 'In progress' },
  { state: 'done', label: 'Done' },
  { state: 'ignored', label: 'Ignore' },
];

/** Merchant checklist buttons (PRD §6). Persists via PATCH /api/findings/:id/progress. */
export function FindingActions({
  findingId,
  state,
}: {
  findingId: string;
  state: ProgressState | null;
}) {
  const [current, setCurrent] = useState<ProgressState>(state ?? 'todo');
  const [saving, setSaving] = useState(false);

  async function update(next: ProgressState) {
    const previous = current;
    setCurrent(next);
    setSaving(true);
    try {
      const res = await fetch(`/api/findings/${findingId}/progress`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: next }),
      });
      if (!res.ok) setCurrent(previous);
    } catch {
      setCurrent(previous);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="radiogroup" aria-label="Progress" className="flex flex-wrap gap-1.5">
      {OPTIONS.map((o) => (
        <button
          key={o.state}
          type="button"
          role="radio"
          aria-checked={current === o.state}
          disabled={saving}
          onClick={() => update(o.state)}
          className={cn(
            'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
            current === o.state
              ? o.state === 'done'
                ? 'border-success bg-success/15 text-success-foreground'
                : o.state === 'ignored'
                  ? 'border-border bg-muted text-muted-foreground'
                  : 'border-primary bg-primary/10 text-primary'
              : 'border-border hover:bg-muted',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
