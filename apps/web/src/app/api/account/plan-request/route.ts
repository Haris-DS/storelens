import { NextResponse } from 'next/server';
import { PlanRequestInputSchema } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/account/plan-request — ask to switch plan. Online payments are not live, so this
 * records a pending request an admin approves (nothing is activated or charged here). A newer
 * request replaces an older pending one.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in to choose a plan.');
    if (user.status === 'suspended')
      return apiError(
        403,
        'ACCOUNT_SUSPENDED',
        'Your account is suspended. Please contact support.',
      );
    const input = await parseBody(req, PlanRequestInputSchema);
    const prisma = db();
    const plan = await prisma.plan.findUnique({
      where: { id: input.planId },
      select: { active: true, name: true },
    });
    if (!plan?.active) return apiError(404, 'PLAN_NOT_FOUND', 'That plan is not available.');
    await prisma.$transaction([
      prisma.planRequest.updateMany({
        where: { userId: user.id, status: 'pending' },
        data: { status: 'canceled', decidedAt: new Date() },
      }),
      prisma.planRequest.create({
        data: {
          userId: user.id,
          planId: input.planId,
          interval: input.interval,
          message: input.message ?? null,
        },
      }),
    ]);
    return NextResponse.json({ ok: true, planName: plan.name }, { status: 201 });
  });
}
