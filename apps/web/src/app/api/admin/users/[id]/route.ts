import { NextResponse } from 'next/server';
import { AdminUserUpdateSchema } from '@storelens/shared';
import { adminOrNull, superAdminOrNull } from '@/lib/admin-billing';
import { deleteUser } from '@/lib/admin-delete';
import { startSignupTrial } from '@/lib/billing';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PATCH /api/admin/users/:id — approve/reject a sign-up, suspend/activate an account and set (or remove) its
 * subscription manually. Manual changes are recorded with the admin's id; no payment is
 * implied — this is how plans are granted before online payments exist.
 */
export function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const admin = await adminOrNull();
    if (!admin) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const input = await parseBody(req, AdminUserUpdateSchema);
    const prisma = db();
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, status: true },
    });
    if (!user) return apiError(404, 'NOT_FOUND', 'User not found.');
    const owner = admin.role === 'superadmin';
    if (user.role === 'superadmin' && !owner)
      return apiError(403, 'FORBIDDEN', 'Only a super admin can change a super admin.');
    if (input.role !== undefined) {
      if (!owner) return apiError(403, 'FORBIDDEN', 'Only a super admin can change roles.');
      if (user.id === admin.id || user.role === 'superadmin')
        return apiError(400, 'ROLE_LOCKED', 'Super admin roles are managed by the environment.');
      await prisma.user.update({ where: { id }, data: { role: input.role } });
    }
    // Billing state is owner-only: staff admins manage accounts, not subscriptions.
    if (input.subscription !== undefined && !owner)
      return apiError(403, 'FORBIDDEN', 'Only a super admin can change subscriptions.');
    if (input.status && input.status !== 'active' && user.id === admin.id)
      return apiError(400, 'SELF_SUSPEND', 'You cannot suspend your own account.');

    if (input.status) await prisma.user.update({ where: { id }, data: { status: input.status } });
    // Approving a sign-up starts the configured trial now (it was held while pending), unless
    // the admin sets a subscription in the same request or the account already has one.
    if (user.status === 'pending' && input.status === 'active' && input.subscription === undefined)
      await startSignupTrial(id).catch(() => undefined);

    if (input.subscription === null) {
      await prisma.subscription.deleteMany({ where: { userId: id } });
    } else if (input.subscription) {
      const s = input.subscription;
      if (s.status === 'trialing' && !s.trialEndsAt)
        return apiError(400, 'TRIAL_END_REQUIRED', 'A trial needs an end date.');
      const plan = await prisma.plan.findUnique({ where: { id: s.planId }, select: { id: true } });
      if (!plan) return apiError(400, 'PLAN_NOT_FOUND', 'Unknown plan.');
      const data = {
        planId: s.planId,
        status: s.status,
        interval: s.interval,
        trialEndsAt: s.trialEndsAt ? new Date(s.trialEndsAt) : null,
        currentPeriodEnd: s.currentPeriodEnd ? new Date(s.currentPeriodEnd) : null,
        notes: s.notes,
        updatedByAdminId: admin.id,
      };
      await prisma.subscription.upsert({
        where: { userId: id },
        create: { userId: id, currentPeriodStart: new Date(), ...data },
        update: data,
      });
    }
    return NextResponse.json({ ok: true });
  });
}

/**
 * DELETE /api/admin/users/:id — super admin only: permanently delete an account, its reports
 * and its sign-in. Super admins (including yourself) cannot be deleted here.
 */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const admin = await superAdminOrNull();
    if (!admin) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const user = await db().user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!user) return apiError(404, 'NOT_FOUND', 'User not found.');
    if (user.id === admin.id || user.role === 'superadmin')
      return apiError(400, 'CANNOT_DELETE', 'Super admin accounts cannot be deleted here.');
    const result = await deleteUser(id);
    console.info('[admin] user deleted', { userId: id, by: admin.id, audits: result.audits });
    return NextResponse.json({ ok: true, ...result });
  });
}
