import { describe, expect, it } from 'vitest';
import { PIPELINE_STEPS } from '@storelens/shared';
import { MemoryAuditRepository } from '../../src/pipeline/repository.js';
import { StepTracker } from '../../src/pipeline/steps.js';

const record = {
  id: 'a1',
  storeId: 's1',
  storeUrl: 'https://x.example',
  storeDomain: 'x.example',
  status: 'queued' as const,
  userId: null,
  notifyEmail: null,
  shareToken: 't',
};

describe('StepTracker', () => {
  it('tracks step state, progress and status transitions and writes after each change', async () => {
    const repo = new MemoryAuditRepository(record);
    const t = new StepTracker('a1', repo);
    expect(t.steps).toHaveLength(PIPELINE_STEPS.length);
    await t.start('validate_url');
    expect(repo.progress.at(-1)?.status).toBe('crawling');
    await t.done('validate_url', 'x.example');
    expect(t.percent).toBe(5);
    await t.start('run_checks');
    expect(repo.progress.at(-1)?.status).toBe('analyzing');
    await t.note('run_checks', 'half way');
    expect(repo.progress.at(-1)?.steps.find((s) => s.key === 'run_checks')?.message).toBe(
      'half way',
    );
    await t.skip('performance', 'not configured');
    expect(t.steps.find((s) => s.key === 'performance')?.status).toBe('skipped');
    t.failCurrent('boom');
    expect(t.steps.find((s) => s.key === 'run_checks')?.status).toBe('failed');
    expect(repo.progress.length).toBe(5);
  });
  it('never throws when progress writes fail', async () => {
    const repo = new MemoryAuditRepository(record);
    repo.updateProgress = async () => {
      throw new Error('db down');
    };
    const errors: unknown[] = [];
    const t = new StepTracker('a1', repo, (e) => errors.push(e));
    await expect(t.start('validate_url')).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
  });
});
