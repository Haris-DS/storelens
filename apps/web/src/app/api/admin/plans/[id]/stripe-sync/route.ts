import { NextResponse } from 'next/server';
import { superAdminOrNull } from '@/lib/admin-billing';
import { apiError, handle } from '@/lib/request';
import { paymentsEnabled, syncPlanToStripe } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/plans/:id/stripe-sync — publish the plan's current prices to Stripe. */
export function POST(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    if (!(await superAdminOrNull())) return apiError(404, 'NOT_FOUND', 'Not found.');
    if (!paymentsEnabled())
      return apiError(409, 'PAYMENTS_DISABLED', 'Add STRIPE_SECRET_KEY to enable payments.');
    const { id } = await ctx.params;
    const ids = await syncPlanToStripe(id);
    return NextResponse.json({ ok: true, ...ids });
  });
}
