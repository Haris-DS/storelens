import { NextResponse } from 'next/server';
import { PlanUpdateSchema } from '@storelens/shared';
import { superAdminOrNull } from '@/lib/admin-billing';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';
import { paymentsEnabled, syncPlanToStripe } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PUT /api/admin/plans/:id — edit a plan's name, prices, limits, features and card copy. */
export function PUT(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    if (!(await superAdminOrNull())) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const input = await parseBody(req, PlanUpdateSchema);
    const plan = await db()
      .plan.update({ where: { id }, data: input })
      .catch(() => null);
    if (!plan) return apiError(404, 'NOT_FOUND', 'Plan not found.');
    // Publish the (possibly new) prices to Stripe so checkout charges exactly what is shown.
    let stripe: 'synced' | 'off' | string = 'off';
    if (paymentsEnabled()) {
      try {
        await syncPlanToStripe(plan.id);
        stripe = 'synced';
      } catch (e) {
        console.error('[stripe] plan sync failed', e);
        stripe = `Saved, but Stripe sync failed: ${(e as Error).message}`;
      }
    }
    return NextResponse.json({ ok: true, updatedAt: plan.updatedAt.toISOString(), stripe });
  });
}
