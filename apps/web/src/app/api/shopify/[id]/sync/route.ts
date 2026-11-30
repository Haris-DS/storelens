import { NextResponse } from 'next/server';
import { isStaff } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';
import { syncConnection } from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/shopify/:id/sync — refresh a connected store's metrics (owner or staff). */
export function POST(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    if (user.status === 'suspended')
      return apiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
    const { id } = await ctx.params;
    const c = await db().shopifyConnection.findUnique({ where: { id }, select: { userId: true } });
    if (!c || (c.userId !== user.id && !isStaff(user.role)))
      return apiError(404, 'NOT_FOUND', 'Not found.');
    const snap = await syncConnection(id);
    const row = await db().shopifyConnection.findUnique({
      where: { id },
      select: { status: true, lastError: true },
    });
    if (!snap)
      return apiError(502, 'SYNC_FAILED', row?.lastError ?? 'Could not refresh the store.');
    return NextResponse.json({ ok: true });
  });
}
