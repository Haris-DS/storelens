import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';
import { revokeConnection } from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DELETE /api/shopify/:id — disconnect: uninstall from Shopify and delete the stored token. */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const { id } = await ctx.params;
    const c = await db().shopifyConnection.findUnique({ where: { id }, select: { userId: true } });
    if (!c || c.userId !== user.id) return apiError(404, 'NOT_FOUND', 'Not found.');
    await revokeConnection(id);
    return NextResponse.json({ ok: true });
  });
}
