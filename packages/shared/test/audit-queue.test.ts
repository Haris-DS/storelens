import { describe, expect, it } from 'vitest';
import { AUDIT_QUEUE, auditJobId, auditLiveness, hasLiveHeartbeat } from '../src/audit-queue';

const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const ago = (ms: number) => new Date(NOW - ms);
const MIN = 60_000;

describe('auditLiveness (ADR-016)', () => {
  it('treats finished audits as finished, whatever their age', () => {
    for (const status of ['done', 'failed']) {
      expect(
        auditLiveness({ status, createdAt: ago(48 * 60 * MIN), lastHeartbeatAt: null }, NOW),
      ).toBe('finished');
    }
  });

  it('never delays or expires an audit a worker is running', () => {
    const running = { status: 'analyzing', lastHeartbeatAt: ago(20_000) };
    expect(auditLiveness({ ...running, createdAt: ago(3 * MIN) }, NOW)).toBe('running');
    expect(auditLiveness({ ...running, createdAt: ago(30 * 60 * MIN) }, NOW)).toBe('running');
  });

  it('keeps a waiting audit in line: queued, then delayed, expired only after 24 hours', () => {
    const queued = { status: 'queued', lastHeartbeatAt: null };
    expect(auditLiveness({ ...queued, createdAt: ago(1 * MIN) }, NOW)).toBe('queued');
    // The old rule failed it at 10 minutes; now it is only reported as delayed.
    expect(auditLiveness({ ...queued, createdAt: ago(10 * MIN) }, NOW)).toBe('delayed');
    expect(auditLiveness({ ...queued, createdAt: ago(23 * 60 * MIN) }, NOW)).toBe('delayed');
    expect(auditLiveness({ ...queued, createdAt: ago(AUDIT_QUEUE.expireAfterMs) }, NOW)).toBe(
      'expired',
    );
  });

  it('reports an audit whose worker stopped mid-run as delayed (it will be restarted)', () => {
    const stale = ago(AUDIT_QUEUE.heartbeatStaleMs + 1_000);
    expect(
      auditLiveness({ status: 'crawling', createdAt: ago(3 * MIN), lastHeartbeatAt: stale }, NOW),
    ).toBe('delayed');
    expect(
      auditLiveness(
        {
          status: 'crawling',
          createdAt: ago(AUDIT_QUEUE.expireAfterMs + MIN),
          lastHeartbeatAt: stale,
        },
        NOW,
      ),
    ).toBe('expired');
  });

  it('reads heartbeats against the stale threshold', () => {
    expect(hasLiveHeartbeat(null, NOW)).toBe(false);
    expect(hasLiveHeartbeat(ago(AUDIT_QUEUE.heartbeatStaleMs - 1), NOW)).toBe(true);
    expect(hasLiveHeartbeat(ago(AUDIT_QUEUE.heartbeatStaleMs), NOW)).toBe(false);
  });

  it('keeps timings consistent with each other', () => {
    expect(AUDIT_QUEUE.heartbeatIntervalMs * 3).toBeLessThanOrEqual(AUDIT_QUEUE.heartbeatStaleMs);
    expect(AUDIT_QUEUE.delayedAfterMs).toBeLessThan(AUDIT_QUEUE.warnAfterMs);
    expect(AUDIT_QUEUE.reconcileGraceMs).toBeLessThan(AUDIT_QUEUE.delayedAfterMs);
    expect(AUDIT_QUEUE.maxRuns).toBeGreaterThanOrEqual(2);
  });

  it('gives every audit one job id', () => {
    expect(auditJobId('abc')).toBe('audit-abc');
  });
});
