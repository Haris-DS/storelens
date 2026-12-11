import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The production deploy applies the report pack migration while the site is live
 * (scripts/vercel-migrate.mjs), and Prisma runs its statements one by one. These tests run it
 * the same way against stand-in "Audit" and "Store" tables in a throwaway schema.
 *
 * Needs Postgres (CI's service container; locally: pnpm dev:services).
 */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = path.resolve(
  import.meta.dirname,
  '../prisma/migrations/20261219000000_report_pack/migration.sql',
);

/** The migration's statements, in order. A `DO $$ … $$` block is one statement. */
function statementsOf(sql: string): string[] {
  const body = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
  const statements: string[] = [];
  let current = '';
  for (const part of body.split(';')) {
    current = current ? `${current};${part}` : part;
    // Inside a dollar-quoted block until its closing `$$`.
    if ((current.match(/\$\$/g)?.length ?? 0) % 2 === 1) continue;
    if (current.trim()) statements.push(current.trim());
    current = '';
  }
  return statements;
}

describe('statementsOf', () => {
  it('keeps a DO block whole', () => {
    expect(
      statementsOf(
        '-- note\nSET a = 1;\nDO $$\nBEGIN\n  CREATE TYPE "T" AS ENUM (\'x\');\nEND $$;\nSELECT 1;\n',
      ),
    ).toEqual([
      'SET a = 1',
      'DO $$\nBEGIN\n  CREATE TYPE "T" AS ENUM (\'x\');\nEND $$',
      'SELECT 1',
    ]);
  });
});

describe.skipIf(!url)('report pack migration (Postgres)', () => {
  const schema = `report_pack_migration_test_${process.pid}`;
  let holder: pg.Client;
  let migrator: pg.Client;
  let statements: string[];

  const migrate = async () => {
    for (const statement of statements) await migrator.query(statement);
  };
  const state = async () => {
    const one = async (sql: string) =>
      (await holder.query<{ v: unknown }>(sql, [schema])).rows[0]?.v;
    return {
      type: await one(
        `SELECT count(*)::int AS v FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
         WHERE n.nspname = $1 AND t.typname = 'ReportDocumentType'`,
      ),
      auditBrand: await one(
        `SELECT count(*)::int AS v FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = 'Audit' AND column_name = 'brand'`,
      ),
      storeBrandName: await one(
        `SELECT count(*)::int AS v FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = 'Store' AND column_name = 'brandName'`,
      ),
      foreignKey: await one(
        `SELECT count(*)::int AS v FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1 AND c.conname = 'AuditDocument_auditId_fkey'`,
      ),
      rowLevelSecurity: await one(
        `SELECT coalesce(bool_and(c.relrowsecurity), false) AS v FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = 'AuditDocument'`,
      ),
    };
  };
  const reset = async () => {
    await holder.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await holder.query(`CREATE SCHEMA "${schema}"`);
    await holder.query(
      `CREATE TYPE "${schema}"."PdfStatus" AS ENUM ('queued', 'rendering', 'ready', 'failed')`,
    );
    await holder.query(`CREATE TABLE "${schema}"."Audit" ("id" TEXT PRIMARY KEY)`);
    await holder.query(`CREATE TABLE "${schema}"."Store" ("id" TEXT PRIMARY KEY)`);
  };
  const complete = {
    type: 1,
    auditBrand: 1,
    storeBrandName: 1,
    foreignKey: 1,
    rowLevelSecurity: true,
  };

  beforeAll(async () => {
    statements = statementsOf(await readFile(MIGRATION, 'utf8'));
    holder = new pg.Client({ connectionString: url });
    migrator = new pg.Client({ connectionString: url });
    await holder.connect();
    await migrator.connect();
    await holder.query(`SET search_path TO "${schema}"`);
    await migrator.query(`SET search_path TO "${schema}"`);
  });
  afterAll(async () => {
    await holder?.query('ROLLBACK').catch(() => undefined);
    await holder?.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined);
    await holder?.end();
    await migrator?.end();
  });

  it('completes over a run that stopped partway, so a failed deploy can simply be retried', async () => {
    await reset();
    // The first statements of an earlier attempt are already applied.
    const stoppedAt = statements.findIndex((s) => s.includes('ALTER TABLE "Store"'));
    expect(stoppedAt).toBeGreaterThan(0);
    for (const statement of statements.slice(0, stoppedAt)) await migrator.query(statement);
    expect((await state()).storeBrandName).toBe(0);

    await migrate();
    expect(await state()).toEqual(complete);
    // And once more over its own result.
    await migrate();
    expect(await state()).toEqual(complete);
  });

  it('gives up on a busy Audit table instead of queueing behind it', async () => {
    await reset();
    // A transaction that keeps reading "Audit" (any query holds this lock until it commits).
    await holder.query('BEGIN');
    await holder.query(`LOCK TABLE "${schema}"."Audit" IN ACCESS SHARE MODE`);
    const started = Date.now();
    await expect(migrate()).rejects.toMatchObject({ code: '55P03' }); // lock_not_available
    expect(Date.now() - started).toBeLessThan(20_000);
    await holder.query('COMMIT');
    await migrator.query('RESET lock_timeout');

    await migrate();
    expect(await state()).toEqual(complete);
  }, 30_000);
});
