import { NextResponse } from 'next/server';
import { superAdminOrNull } from '@/lib/admin-billing';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DELETE /api/admin/auth-events/:id — super admin only: remove one sign-up / sign-in log entry. */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const admin = await superAdminOrNull();
    if (!admin) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const removed = await db()
      .authEvent.delete({ where: { id } })
      .catch(() => null);
    if (!removed) return apiError(404, 'NOT_FOUND', 'Entry not found.');
    console.warn('[admin] auth event deleted', { eventId: id, by: admin.id });
    return NextResponse.json({ ok: true });
  });
}
