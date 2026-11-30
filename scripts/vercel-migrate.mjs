#!/usr/bin/env node
/**
 * Runs `prisma migrate deploy` before the web build on Vercel production deploys, so the
 * database schema always matches the code being released.
 *
 * - Only when VERCEL_ENV=production (preview deploys never touch the production database).
 * - Uses DIRECT_URL when set; otherwise DATABASE_URL (a Supabase transaction-pooler URL is
 *   switched to the session pooler on port 5432, which supports migrations).
 * - Times out after 4 minutes so a stuck migration fails the deploy instead of hanging it.
 * - `migrate deploy` only applies pending migrations and never resets or drops data.
 * - A failed migration fails the build, so broken code is never released over an old schema.
 * - Set SKIP_DB_MIGRATE=1 to skip in an emergency.
 */
import { spawnSync } from 'node:child_process';

const env = process.env.VERCEL_ENV;
if (env !== 'production') {
  console.log(`[migrate] skipped (VERCEL_ENV=${env ?? 'unset'})`);
  process.exit(0);
}
if (process.env.SKIP_DB_MIGRATE === '1') {
  console.log('[migrate] skipped (SKIP_DB_MIGRATE=1)');
  process.exit(0);
}
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error('[migrate] DIRECT_URL / DATABASE_URL is not set for production builds.');
  process.exit(1);
}

/**
 * Supabase's transaction pooler (port 6543) cannot run migrations (no session-level advisory
 * locks — `migrate deploy` hangs). Its session pooler is the same host on port 5432, so when
 * no DIRECT_URL is configured we derive one from DATABASE_URL.
 */
const migrateEnv = { ...process.env };
let source = process.env.DIRECT_URL ? 'DIRECT_URL' : 'DATABASE_URL';
if (!process.env.DIRECT_URL) {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('pooler.supabase.com') && u.port === '6543') {
      u.port = '5432';
      u.searchParams.delete('pgbouncer');
      u.searchParams.delete('connection_limit');
      migrateEnv.DIRECT_URL = u.toString();
      source = 'DATABASE_URL (Supabase session pooler, port 5432)';
    }
  } catch {
    /* unparseable: let Prisma report it */
  }
}
let host = 'unknown';
try {
  host = new URL(migrateEnv.DIRECT_URL ?? url).host;
} catch {
  /* keep "unknown" */
}
console.log(`[migrate] applying pending migrations to ${host} via ${source}`);

const r = spawnSync('pnpm', ['--filter', '@storelens/db', 'exec', 'prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: migrateEnv,
  // Never hang a deploy: a stuck migration fails it instead.
  timeout: 4 * 60 * 1000,
});
if (r.error || r.status !== 0) {
  if (r.error) console.error(`[migrate] ${r.error.message}`);
  console.error('[migrate] prisma migrate deploy failed — aborting the deploy.');
  process.exit(r.status ?? 1);
}
console.log('[migrate] done');
