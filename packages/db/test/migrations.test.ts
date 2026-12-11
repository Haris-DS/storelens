import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';
import { localMigrations, migrationsDir, pendingMigrations } from '../src/migrations';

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

/**
 * The production deploy applies this migration while the site is live (scripts/vercel-migrate.mjs).
 * It runs here against a throwaway "Audit" table in its own schema, statement by statement as
 * Prisma runs it, while another transaction holds the table.
 */
describe.skipIf(!url)('audit queue recovery migration (Postgres)', () => {
  const schema = `migration_lock_test_${process.pid}`;
  let holder: pg.Client;
  let migrator: pg.Client;
  let statements: string[];

  const columns = async (): Promise<string[]> => {
    const { rows } = await holder.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = 'Audit' ORDER BY column_name`,
      [schema],
    );
    return rows.map((r) => r.column_name);
  };
  const migrate = async () => {
    for (const statement of statements) await migrator.query(statement);
  };

  beforeAll(async () => {
    const sql = await readFile(
      path.join(migrationsDir(), '20261218000000_audit_queue_recovery', 'migration.sql'),
      'utf8',
    );
    statements = sql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    holder = new pg.Client({ connectionString: url });
    migrator = new pg.Client({ connectionString: url });
    await holder.connect();
    await migrator.connect();
    await holder.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await holder.query(`CREATE SCHEMA "${schema}"`);
    await holder.query(`CREATE TABLE "${schema}"."Audit" ("id" TEXT PRIMARY KEY)`);
    await holder.query(`SET search_path TO "${schema}"`);
    await migrator.query(`SET search_path TO "${schema}"`);
  });
  afterAll(async () => {
    await holder?.query('ROLLBACK').catch(() => undefined);
    await holder?.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined);
    await holder?.end();
    await migrator?.end();
  });

  it('gives up on a busy Audit table instead of queueing behind it, and changes nothing', async () => {
    // A transaction that keeps reading "Audit" (any query holds this lock until it commits).
    await holder.query('BEGIN');
    await holder.query('LOCK TABLE "Audit" IN ACCESS SHARE MODE');
    const started = Date.now();
    await expect(migrate()).rejects.toMatchObject({ code: '55P03' }); // lock_not_available
    expect(Date.now() - started).toBeLessThan(20_000);
    await holder.query('COMMIT');
    // One statement: no column was added, so marking it rolled back and deploying again is safe.
    expect(await columns()).toEqual(['id']);

    await migrate();
    expect(await columns()).toEqual(['attempts', 'id', 'lastHeartbeatAt']);
  }, 30_000);
});
