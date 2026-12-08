import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';
import { localMigrations, pendingMigrations } from '../src/migrations';

describe('localMigrations', () => {
  it('lists the migration folders in order', async () => {
    const names = await localMigrations();
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual([...names].sort());
    // Named by sequence (yyyymmddhhmmss_name): a new folder must sort after every applied one.
    for (const name of names) expect(name).toMatch(/^\d{14}_[a-z0-9_]+$/);
  });
});

/** Needs a migrated Postgres (CI's service container; locally: pnpm dev:services + db:deploy). */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('pendingMigrations (Postgres)', () => {
  let prisma: PrismaClient;
  let dir: string;

  beforeAll(async () => {
    prisma = createPrismaClient({ connectionString: url ?? '', maxConnections: 1 });
    dir = await mkdtemp(path.join(os.tmpdir(), 'storelens-migrations-'));
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await rm(dir, { recursive: true, force: true });
  });

  it('is empty when every migration of this code is applied', async () => {
    expect(await pendingMigrations(prisma)).toEqual([]);
  });

  it('names the migrations the database has not applied yet', async () => {
    // This code's migrations plus a newer one the database has never seen (merged, not deployed).
    for (const name of await localMigrations()) await mkdir(path.join(dir, name));
    await mkdir(path.join(dir, '29991231000000_not_deployed_yet'));
    expect(await pendingMigrations(prisma, dir)).toEqual(['29991231000000_not_deployed_yet']);
  });

  it('is null for a database without migration history', async () => {
    const noHistory = {
      $queryRaw: (async () => [{ name: null }]) as unknown as PrismaClient['$queryRaw'],
    };
    expect(await pendingMigrations(noHistory, dir)).toBeNull();
  });
});
