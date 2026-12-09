'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LEAD_STATUSES, type LeadStatus } from '@storelens/shared';

export function LeadStatusSelect({ leadId, status }: { leadId: string; status: LeadStatus }) {
  const router = useRouter();
  const [value, setValue] = useState<LeadStatus>(status);
  const [saving, setSaving] = useState(false);
  async function change(next: LeadStatus) {
    const prev = value;
    setValue(next);
    setSaving(true);
    const res = await fetch(`/api/admin/leads/${leadId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    setSaving(false);
    if (!res.ok) setValue(prev);
    else router.refresh();
  }
  return (
    <label className="text-xs text-muted-foreground">
      Status
      <select
        value={value}
        disabled={saving}
        onChange={(e) => change(e.target.value as LeadStatus)}
        className="ml-2 rounded-md border border-input bg-background px-2 py-1 text-base pointer-fine:text-sm capitalize text-foreground"
      >
        {LEAD_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}
