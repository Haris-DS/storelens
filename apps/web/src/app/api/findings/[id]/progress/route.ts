import { NextResponse } from 'next/server';
import { UpdateProgressInputSchema, isStaff } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PATCH /api/findings/:id/progress — merchant checklist (PRD §6). Owner or admin only. */
export function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const input = await parseBody(req, UpdateProgressInputSchema);
    const user = await currentUser();
    if (!user) return apiError(401, 'UNAUTHENTICATED', 'Sign in to track your progress.');
    const prisma = db();
    const finding = await prisma.finding.findUnique({
      where: { id },
      select: { id: true, audit: { select: { userId: true } } },
    });
    if (!finding || (finding.audit.userId !== user.id && !isStaff(user.role)))
      return apiError(404, 'NOT_FOUND', 'Finding not found.');
    await prisma.findingProgress.upsert({
      where: { findingId_userId: { findingId: id, userId: user.id } },
      create: { findingId: id, userId: user.id, state: input.state },
      update: { state: input.state },
    });
    return NextResponse.json({ ok: true, state: input.state });
  });
}
