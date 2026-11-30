import { NextResponse } from 'next/server';
import { isSuperAdmin, sanitizePixels } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';
import { savePixels, ShopifyApiError } from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PUT /api/shopify/:id/pixels — save tracking pixel ids and install/remove the loader. */
export function PUT(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    if (user.status === 'suspended')
      return apiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
    const { id } = await ctx.params;
    const c = await db().shopifyConnection.findUnique({ where: { id }, select: { userId: true } });
    if (!c || (c.userId !== user.id && !isSuperAdmin(user.role)))
      return apiError(404, 'NOT_FOUND', 'Not found.');
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const { pixels, errors } = sanitizePixels(body);
    if (Object.keys(errors).length)
      return apiError(400, 'INVALID_PIXELS', 'Please fix the highlighted ids.', {
        fieldErrors: Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, [v]])),
      });
    try {
      const r = await savePixels(id, pixels);
      return NextResponse.json({ ok: true, ...r });
    } catch (e) {
      if (e instanceof ShopifyApiError)
        return apiError(e.status === 403 ? 403 : 400, 'SHOPIFY', e.message);
      throw e;
    }
  });
}
