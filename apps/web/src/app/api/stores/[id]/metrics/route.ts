import { NextResponse } from 'next/server';
import { StoreMetricsInputSchema } from '@storelens/shared';
import { canManageStore } from '@/lib/access';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PUT /api/stores/:id/metrics — the merchant's traffic & sales inputs for revenue estimates
 * (Phase 2, B1). Upserts one row per store; estimates are recomputed when the report renders.
 */
export function PUT(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const access = await canManageStore(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    const input = await parseBody(req, StoreMetricsInputSchema);
    const metrics = await db().storeMetrics.upsert({
      where: { storeId: id },
      create: { storeId: id, ...input, source: 'manual', updatedByUserId: access.userId },
      update: { ...input, source: 'manual', updatedByUserId: access.userId },
    });
    return NextResponse.json({ ok: true, updatedAt: metrics.updatedAt.toISOString() });
  });
}

/** DELETE /api/stores/:id/metrics — remove the inputs; the report stops showing estimates. */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const access = await canManageStore(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    await db().storeMetrics.deleteMany({ where: { storeId: id } });
    return NextResponse.json({ ok: true });
  });
}
