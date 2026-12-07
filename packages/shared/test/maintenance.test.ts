import { describe, expect, it } from 'vitest';
import {
  isRetentionDue,
  isRetentionOverdue,
  parseRetentionStatus,
  type RetentionStatus,
} from '../src/maintenance';

const now = new Date('2026-12-07T12:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const status = (lastSuccessAt?: string): RetentionStatus => ({
  mode: 'report',
  lastRunAt: hoursAgo(1),
  ok: true,
  ...(lastSuccessAt ? { lastSuccessAt } : {}),
});

describe('retention status', () => {
  it('is due and overdue when it never ran', () => {
    expect(isRetentionDue(null, now)).toBe(true);
    expect(isRetentionOverdue(null, now)).toBe(true);
    expect(isRetentionDue(status(), now)).toBe(true);
  });

  it('is due after 20 hours and overdue after 48 hours', () => {
    expect(isRetentionDue(status(hoursAgo(19)), now)).toBe(false);
    expect(isRetentionDue(status(hoursAgo(20)), now)).toBe(true);
    expect(isRetentionOverdue(status(hoursAgo(47)), now)).toBe(false);
    expect(isRetentionOverdue(status(hoursAgo(48)), now)).toBe(true);
  });

  it('parses what the worker writes and rejects anything else', () => {
    const written = {
      mode: 'delete',
      lastRunAt: hoursAgo(1),
      ok: true,
      lastSuccessAt: hoursAgo(1),
      counts: { expiredAudits: 3, expiredWithLeads: 1, orphanStores: 2, oldAuthEvents: 0 },
    };
    expect(parseRetentionStatus(written)?.counts?.deletedAudits).toBe(0);
    expect(parseRetentionStatus({ mode: 'wipe', lastRunAt: 'x', ok: true })).toBeNull();
    expect(parseRetentionStatus(null)).toBeNull();
  });
});
