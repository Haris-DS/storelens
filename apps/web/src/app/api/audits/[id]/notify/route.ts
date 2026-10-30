import { NextResponse } from 'next/server';
import { NotifyInputSchema } from '@storelens/shared';
import { canManageAudit } from '@/lib/access';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PATCH /api/audits/:id/notify — "email me when it's ready" from the progress screen. */
export function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const input = await parseBody(req, NotifyInputSchema);
    const access = await canManageAudit(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    await db().audit.update({ where: { id }, data: { notifyEmail: input.email } });
    return NextResponse.json({ ok: true });
  });
}
