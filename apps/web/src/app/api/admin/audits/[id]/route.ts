import { NextResponse } from 'next/server';
import { superAdminOrNull } from '@/lib/admin-billing';
import { deleteAudits } from '@/lib/admin-delete';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DELETE /api/admin/audits/:id — super admin only: permanently delete a report. */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const admin = await superAdminOrNull();
    if (!admin) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const audit = await db().audit.findUnique({ where: { id }, select: { id: true } });
    if (!audit) return apiError(404, 'NOT_FOUND', 'Report not found.');
    const deleted = await deleteAudits([id]);
    console.warn('[admin] audit deleted', { auditId: id, by: admin.id, rows: deleted });
    return NextResponse.json({ ok: true, deleted });
  });
}
