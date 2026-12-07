import { NextResponse } from 'next/server';
import { adminOrNull } from '@/lib/admin-billing';
import { healthBody, loadHealthDetails, runHealthChecks, withDeadline } from '@/lib/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A signed-in staff member gets the details; anything else (or a slow lookup) gets the summary. */
async function isStaff(): Promise<boolean> {
  try {
    return (await withDeadline(adminOrNull)) !== null;
  } catch {
    return false;
  }
}

/**
 * Health check for uptime monitors: 200 `{ "status": "ok" }` when the database and Redis answer,
 * else 503 `{ "status": "degraded" }`. Staff also see per-dependency results, queue backlog,
 * worker dispatch status and the deployed commit. Never cached.
 */
export async function GET(): Promise<Response> {
  const [checks, staff] = await Promise.all([runHealthChecks(), isStaff()]);
  const details = staff ? await loadHealthDetails(checks) : null;
  return NextResponse.json(healthBody(checks, details), {
    status: checks.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
