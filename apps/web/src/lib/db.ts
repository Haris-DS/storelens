import 'server-only';
import { getPrisma } from '@storelens/db';

/**
 * Prisma singleton for route handlers and server components. Serverless instances share one
 * small database pool (Supabase's session pooler allows 15 clients in total), so each instance
 * holds at most 2 connections and releases idle ones after 5 s. Queries beyond that wait for a
 * free connection instead of failing with EMAXCONNSESSION.
 */
const WEB_POOL_MAX = 2;
const WEB_IDLE_MS = 5_000;

export function db() {
  const configured = Number.parseInt(process.env.DATABASE_POOL_MAX ?? '', 10);
  process.env.DATABASE_POOL_MAX = String(
    Number.isFinite(configured) && configured > 0
      ? Math.min(configured, WEB_POOL_MAX)
      : WEB_POOL_MAX,
  );
  process.env.DATABASE_IDLE_MS ??= String(WEB_IDLE_MS);
  return getPrisma();
}
