import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const queryRaw = vi.fn();
vi.mock('@/lib/db', () => ({ db: () => ({ $queryRaw: queryRaw }) }));

const { AI_DAILY_LIMITS, aiUsageDay, takeAiBudget, withinAiBudget } =
  await import('@/lib/ai/budget');

describe('AI daily budget', () => {
  beforeEach(() => {
    queryRaw.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('counts per UTC day', () => {
    expect(aiUsageDay(new Date('2026-12-08T23:59:59.999Z'))).toBe('2026-12-08');
    expect(aiUsageDay(new Date('2026-12-09T00:00:00.000Z'))).toBe('2026-12-09');
  });

  it('allows requests up to the limit, including the last one', () => {
    const limit = AI_DAILY_LIMITS.sales_chat;
    expect(withinAiBudget('sales_chat', 1)).toBe(true);
    expect(withinAiBudget('sales_chat', limit)).toBe(true);
    expect(withinAiBudget('sales_chat', limit + 1)).toBe(false);
  });

  it('uses the counter returned by the database', async () => {
    queryRaw.mockResolvedValueOnce([{ count: 5 }]);
    await expect(takeAiBudget('report_chat')).resolves.toBe(true);
    queryRaw.mockResolvedValueOnce([{ count: AI_DAILY_LIMITS.report_chat + 1 }]);
    await expect(takeAiBudget('report_chat')).resolves.toBe(false);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('allows the request when the counter fails (the per-IP limits still apply)', async () => {
    queryRaw.mockRejectedValueOnce(new Error('connection refused'));
    await expect(takeAiBudget('brief')).resolves.toBe(true);
  });
});
