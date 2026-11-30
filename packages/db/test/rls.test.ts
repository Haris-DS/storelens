import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard for the P0 RLS migration: every table must stay closed to Supabase's Data API.
 * Tables that existed when 20261130000000_p0_security ran are covered by its loop; any table
 * created by a later migration must enable RLS in that same migration.
 */
const MIGRATIONS = path.resolve(import.meta.dirname, '../prisma/migrations');
const RLS_MIGRATION = '20261130000000_p0_security';

const dirs = readdirSync(MIGRATIONS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const sql = (dir: string) => readFileSync(path.join(MIGRATIONS, dir, 'migration.sql'), 'utf8');

describe('row-level security migrations', () => {
  it('the RLS lockdown migration exists and enables RLS on all public tables', () => {
    expect(dirs).toContain(RLS_MIGRATION);
    const body = sql(RLS_MIGRATION);
    expect(body).toMatch(/FROM pg_tables WHERE schemaname = 'public'/);
    expect(body).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(body).toMatch(/REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon/);
  });

  it('every table created after the lockdown enables RLS', () => {
    const later = dirs.filter((d) => d > RLS_MIGRATION);
    for (const dir of later) {
      const body = sql(dir);
      for (const m of body.matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?"?(\w+)"?/gi)) {
        const table = m[1] ?? '';
        const rls = new RegExp(
          `ALTER TABLE\\s+(?:public\\.)?"?${table}"?\\s+ENABLE ROW LEVEL SECURITY`,
          'i',
        );
        expect(body, `${dir}: table "${table}" must enable RLS`).toMatch(rls);
      }
    }
  });
});
