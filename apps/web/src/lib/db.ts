import 'server-only';
import { getPrisma } from '@storelens/db';

/** Prisma singleton for route handlers and server components (small pool for serverless). */
export function db() {
  if (!process.env.DATABASE_POOL_MAX) process.env.DATABASE_POOL_MAX = '3';
  return getPrisma();
}
