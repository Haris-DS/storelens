import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSuperAdmin } from '@storelens/shared';
import { adminOrNull, periodEnd } from '@/lib/admin-billing';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({ decision: z.enum(['approve', 'reject']) });

/**
 * POST /api/admin/plan-requests/:id — approve (activates the plan for one billing period,
 * renewable by the admin until payments are integrated) or reject a customer's plan request.
 * Approving grants a paid plan, so only the owner (super admin) may approve; any staff member
 * may reject.
 */
export function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const admin = await adminOrNull();
    if (!admin) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const { decision } = await parseBody(req, Body);
    if (decision === 'approve' && !isSuperAdmin(admin.role))
      return apiError(403, 'OWNER_ONLY', 'Only the owner can activate paid plans.');
    const prisma = db();
    const request = await prisma.planRequest.findUnique({ where: { id } });
    if (!request || request.status !== 'pending')
      return apiError(409, 'NOT_PENDING', 'This request was already handled.');
    const now = new Date();
    if (decision === 'reject') {
      await prisma.planRequest.update({
        where: { id },
        data: { status: 'rejected', decidedById: admin.id, decidedAt: now },
      });
      return NextResponse.json({ ok: true });
    }
    const sub = {
      planId: request.planId,
      status: 'active' as const,
      interval: request.interval,
      trialEndsAt: null,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd(now, request.interval),
      updatedByAdminId: admin.id,
      notes: 'Activated from plan request (manual, before online payments).',
    };
    await prisma.$transaction([
      prisma.subscription.upsert({
        where: { userId: request.userId },
        create: { userId: request.userId, ...sub },
        update: sub,
      }),
      prisma.planRequest.update({
        where: { id },
        data: { status: 'approved', decidedById: admin.id, decidedAt: now },
      }),
    ]);
    return NextResponse.json({ ok: true });
  });
}
