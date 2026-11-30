import { NextResponse } from 'next/server';
import { PlanUpdateSchema } from '@storelens/shared';
import { adminOrNull } from '@/lib/admin-billing';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PUT /api/admin/plans/:id — edit a plan's name, prices, limits, features and card copy. */
export function PUT(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    if (!(await adminOrNull())) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const input = await parseBody(req, PlanUpdateSchema);
    const plan = await db()
      .plan.update({ where: { id }, data: input })
      .catch(() => null);
    if (!plan) return apiError(404, 'NOT_FOUND', 'Plan not found.');
    return NextResponse.json({ ok: true, updatedAt: plan.updatedAt.toISOString() });
  });
}
