import { describe, expect, it } from 'vitest';
import { describeRetention } from '@/lib/retention-summary';

const counts = {
  expiredAudits: 12,
  expiredWithLeads: 2,
  orphanStores: 1,
  oldAuthEvents: 0,
  deletedAudits: 0,
};
const base = { lastRunAt: '2026-12-07T04:00:00.000Z', lastSuccessAt: '2026-12-07T04:00:00.000Z' };

describe('admin data clean-up card', () => {
  it('flags a clean-up that never ran', () => {
    expect(describeRetention(null, true)).toMatchObject({
      headline: 'Never ran',
      tone: 'text-destructive',
    });
  });

  it('shows what report mode found without claiming anything was deleted', () => {
    const s = describeRetention({ ...base, mode: 'report', ok: true, counts }, false);
    expect(s.headline).toBe('Report only: nothing is deleted');
    expect(s.detail).toContain('12 anonymous audits older than 30 days (2 with a lead');
    expect(s.detail).toContain('1 store left with no audits');
    expect(s.detail).toContain('until the owner approves it');
  });

  it('reports deletions and failures', () => {
    const deleted = describeRetention(
      { ...base, mode: 'delete', ok: true, counts: { ...counts, deletedAudits: 1 } },
      false,
    );
    expect(deleted.headline).toBe('Deleted 1 expired audit');
    const failed = describeRetention(
      { ...base, mode: 'delete', ok: false, error: 'Error: db down' },
      true,
    );
    expect(failed).toMatchObject({ headline: 'Last run failed', detail: 'Error: db down' });
  });
});
