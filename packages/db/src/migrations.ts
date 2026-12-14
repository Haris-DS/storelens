import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '../generated/prisma/client';

/**
 * This package's migrations: the schema the code that ships with them expects. Node-only (the
 * worker), so this module is a separate entry point (`@storelens/db/migrations`) that the web
 * app's bundle never includes.
 */
export function migrationsDir(): string {
  return path.resolve(import.meta.dirname, '../prisma/migrations');
}

/** Migration folder names in `dir`, oldest first (they are named by sequence). */
export async function localMigrations(dir = migrationsDir()): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

/**
 * Migrations this code ships with that the database has not applied yet: empty when the schema
 * is current.
 *
 * Production applies migrations when the web app is deployed (`scripts/vercel-migrate.mjs`), but
 * the worker runs the latest `main` as soon as it is merged. A worker that started on new code
 * before the deploy would fail every job on the missing columns, so it checks this first and
 * takes no job until the deploy has run (ADR-016).
 *
 * Null when the database has no migration history (`_prisma_migrations` missing): a database
 * not managed by `prisma migrate`, such as a schema created with `db push` for a test.
 */
export async function pendingMigrations(
  prisma: Pick<PrismaClient, '$queryRaw'>,
  dir = migrationsDir(),
): Promise<string[] | null> {
  const local = await localMigrations(dir);
  const [table] = await prisma.$queryRaw<Array<{ name: string | null }>>`
    SELECT to_regclass('_prisma_migrations')::text AS name`;
  if (!table?.name) return null;
  const applied = await prisma.$queryRaw<Array<{ migration_name: string }>>`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  const done = new Set(applied.map((row) => row.migration_name));
  return local.filter((name) => !done.has(name));
}
