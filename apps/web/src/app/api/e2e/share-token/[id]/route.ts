import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isProduction } from '@/lib/env';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Test-only helper: returns an audit's share token so the E2E suite can open /r/[token]
 * without completing the email gate. Enabled solely by E2E_HELPERS=true and never in
 * production; otherwise it behaves like any unknown route (404).
 */
export function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    // isProduction() reads NODE_ENV at runtime. A literal `process.env.NODE_ENV` here is
    // inlined as "production" by `next build`, which made this route 404 under `next start`
    // even in the E2E stack (NODE_ENV=test).
    if (isProduction() || process.env.E2E_HELPERS !== 'true')
      return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const audit = await db().audit.findUnique({ where: { id }, select: { shareToken: true } });
    if (!audit) return apiError(404, 'NOT_FOUND', 'Not found.');
    return NextResponse.json({ shareToken: audit.shareToken });
  });
}
