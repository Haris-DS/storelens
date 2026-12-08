import { NextResponse } from 'next/server';
import { z } from 'zod';
import { LeadStatusSchema, isStaff } from '@storelens/shared';
import { superAdminOrNull } from '@/lib/admin-billing';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({ status: LeadStatusSchema });

/** PATCH /api/admin/leads/:id — update lead status (admin only). */
export function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user || !isStaff(user.role)) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const { status } = await parseBody(req, Body);
    const lead = await db()
      .lead.update({ where: { id }, data: { status } })
      .catch(() => null);
    if (!lead) return apiError(404, 'NOT_FOUND', 'Lead not found.');
    return NextResponse.json({ ok: true, status: lead.status });
  });
}

/** DELETE /api/admin/leads/:id — super admin only: permanently delete a lead. */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const admin = await superAdminOrNull();
    if (!admin) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const removed = await db()
      .lead.delete({ where: { id } })
      .catch(() => null);
    if (!removed) return apiError(404, 'NOT_FOUND', 'Lead not found.');
    console.warn('[admin] lead deleted', { leadId: id, by: admin.id });
    return NextResponse.json({ ok: true });
  });
}
