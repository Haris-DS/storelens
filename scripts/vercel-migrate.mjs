#!/usr/bin/env node
/**
 * Runs `prisma migrate deploy` before the web build on Vercel production deploys, so the
 * database schema always matches the code being released.
 *
 * - Only when VERCEL_ENV=production (preview deploys never touch the production database).
 * - Uses DIRECT_URL (non-pooled) when set, else DATABASE_URL; see packages/db/prisma.config.ts.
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
let host = 'unknown';
try {
  host = new URL(url).host;
} catch {
  /* keep "unknown" */
}
console.log(
  `[migrate] applying pending migrations to ${host} using ${process.env.DIRECT_URL ? 'DIRECT_URL' : 'DATABASE_URL'}`,
);
if (!process.env.DIRECT_URL && /:6543|pooler/.test(url))
  console.warn(
    '[migrate] DATABASE_URL looks like a connection pooler; set DIRECT_URL (port 5432) if migrations hang.',
  );

const r = spawnSync('pnpm', ['--filter', '@storelens/db', 'exec', 'prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: process.env,
});
if (r.status !== 0) {
  console.error('[migrate] prisma migrate deploy failed — aborting the deploy.');
  process.exit(r.status ?? 1);
}
console.log('[migrate] done');
