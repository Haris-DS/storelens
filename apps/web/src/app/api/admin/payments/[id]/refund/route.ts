import { NextResponse } from 'next/server';
import { superAdminOrNull } from '@/lib/admin-billing';
import { apiError, handle } from '@/lib/request';
import { refundPayment } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/payments/:id/refund — full refund of a successful card payment. */
export function POST(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    if (!(await superAdminOrNull())) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    try {
      await refundPayment(id);
    } catch (e) {
      return apiError(400, 'REFUND_FAILED', (e as Error).message);
    }
    return NextResponse.json({ ok: true });
  });
}
