import { describe, expect, it } from 'vitest';
import { RETENTION_STATUS_KEY, type RetentionStatus } from '@storelens/shared';
import type { Env } from '../../src/env';
import { runRetentionCleanup, scheduleRetentionCatchUp } from '../../src/jobs/maintenance';
import type { Storage } from '../../src/services/storage';

const NOW = new Date('2026-12-07T12:00:00Z');

/** In-memory stand-in for the few Prisma calls the clean-up makes. */
function fakePrisma(opts: { expired?: string[]; setting?: unknown; failCount?: boolean } = {}) {
  let expired = [...(opts.expired ?? [])];
  const deleted: string[] = [];
  const settings = new Map<string, unknown>();
  if (opts.setting !== undefined) settings.set(RETENTION_STATUS_KEY, opts.setting);
  const prisma = {
    platformSetting: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        settings.has(where.key) ? { key: where.key, value: settings.get(where.key) } : null,
      upsert: async (args: { where: { key: string }; create: { value: unknown } }) => {
        settings.set(args.where.key, args.create.value);
        return {};
      },
    },
    audit: {
      count: async (args: { where: { leads?: unknown } }) => {
        if (opts.failCount) throw new Error('db down');
        return args.where.leads ? 1 : expired.length;
      },
      findMany: async ({ take }: { take: number }) => expired.slice(0, take).map((id) => ({ id })),
      delete: async ({ where }: { where: { id: string } }) => {
        expired = expired.filter((id) => id !== where.id);
        deleted.push(where.id);
        return {};
      },
    },
    store: {
      count: async () => 2,
      deleteMany: async () => ({ count: 2 }),
    },
    authEvent: {
      count: async () => 4,
      deleteMany: async () => ({ count: 4 }),
    },
  };
  return { prisma: prisma as never, deleted, settings };
}

const storage = (prefixes: string[]) =>
  ({
    deletePrefix: async (prefix: string) => {
      prefixes.push(prefix);
      return 1;
    },
  }) as unknown as Storage;

const env = { RETENTION_MODE: 'report' } as Env;

describe('retention clean-up', () => {
  it('report mode counts what is due, deletes nothing and records the run', async () => {
    const db = fakePrisma({ expired: ['a1', 'a2', 'a3'] });
    const prefixes: string[] = [];
    const result = await runRetentionCleanup({
      prisma: db.prisma,
      env,
      storage: storage(prefixes),
      now: () => NOW,
    });
    expect(result).toMatchObject({
      mode: 'report',
      expiredAudits: 3,
      expiredWithLeads: 1,
      orphanStores: 2,
      oldAuthEvents: 4,
      deletedAudits: 0,
    });
    expect(db.deleted).toEqual([]);
    expect(prefixes).toEqual([]);
    const recorded = db.settings.get(RETENTION_STATUS_KEY) as RetentionStatus;
    expect(recorded).toMatchObject({
      mode: 'report',
      ok: true,
      lastSuccessAt: NOW.toISOString(),
      counts: { expiredAudits: 3 },
    });
  });

  it('delete mode removes files then rows, and records what it deleted', async () => {
    const db = fakePrisma({ expired: ['a1', 'a2'] });
    const prefixes: string[] = [];
    const result = await runRetentionCleanup({
      prisma: db.prisma,
      env,
      mode: 'delete',
      storage: storage(prefixes),
      now: () => NOW,
    });
    expect(prefixes).toEqual(['audits/a1/', 'audits/a2/']);
    expect(db.deleted).toEqual(['a1', 'a2']);
    expect(result).toMatchObject({ mode: 'delete', expiredAudits: 2, deletedAudits: 2 });
    expect(db.settings.get(RETENTION_STATUS_KEY)).toMatchObject({
      mode: 'delete',
      ok: true,
      counts: { deletedAudits: 2, orphanStores: 2, oldAuthEvents: 4 },
    });
  });

  it('records a failed run but keeps the last success', async () => {
    const lastSuccessAt = '2026-12-06T04:00:00.000Z';
    const db = fakePrisma({
      failCount: true,
      setting: { mode: 'report', lastRunAt: lastSuccessAt, ok: true, lastSuccessAt },
    });
    await expect(
      runRetentionCleanup({ prisma: db.prisma, env, storage: storage([]), now: () => NOW }),
    ).rejects.toThrow('db down');
    expect(db.settings.get(RETENTION_STATUS_KEY)).toMatchObject({
      ok: false,
      error: 'Error: db down',
      lastSuccessAt,
    });
  });
});

describe('retention catch-up on worker start', () => {
  const queue = () => {
    const added: { name: string; opts: { jobId?: string } }[] = [];
    return {
      added,
      add: async (name: string, _data: unknown, opts: { jobId?: string }) => {
        added.push({ name, opts });
        return {} as never;
      },
    };
  };

  it('queues one run per day when it never ran', async () => {
    const q = queue();
    const r = await scheduleRetentionCatchUp({ prisma: fakePrisma().prisma, queue: q, now: NOW });
    expect(r).toEqual({ queued: true, overdue: true });
    expect(q.added).toEqual([
      {
        name: 'retention_cleanup',
        opts: expect.objectContaining({ jobId: 'retention-catchup-2026-12-07' }),
      },
    ]);
  });

  it('does nothing when the last success is recent', async () => {
    const recent = new Date(NOW.getTime() - 3 * 3_600_000).toISOString();
    const q = queue();
    const r = await scheduleRetentionCatchUp({
      prisma: fakePrisma({
        setting: { mode: 'report', lastRunAt: recent, ok: true, lastSuccessAt: recent },
      }).prisma,
      queue: q,
      now: NOW,
    });
    expect(r).toEqual({ queued: false, overdue: false });
    expect(q.added).toEqual([]);
  });
});
