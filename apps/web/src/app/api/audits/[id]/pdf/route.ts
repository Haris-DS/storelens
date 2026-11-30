import { NextResponse } from 'next/server';
import { canManageAudit } from '@/lib/access';
import { featuresForOwner } from '@/lib/billing';
import { db } from '@/lib/db';
import { enqueuePdf } from '@/lib/queue';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/audits/:id/pdf — request a PDF render (owner/admin; anonymous creators are gated). */
export function POST(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const access = await canManageAudit(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    if (access.role === 'creator')
      return apiError(403, 'GATED', 'Unlock the full report with your email to export a PDF.');
    const prisma = db();
    const audit = await prisma.audit.findUnique({
      where: { id },
      select: { status: true, pdfStatus: true, pdfUrl: true, userId: true },
    });
    if (!audit) return apiError(404, 'NOT_FOUND', 'Audit not found.');
    // PDF export is a plan feature of the audit owner (admins always allowed).
    if (access.role !== 'admin' && !(await featuresForOwner(audit.userId)).pdfExport)
      return apiError(402, 'PLAN_FEATURE', 'PDF export is included in Premium and Ultra plans.');
    if (audit.status !== 'done')
      return apiError(409, 'NOT_READY', 'The audit has not finished yet.');
    if (audit.pdfStatus === 'ready' && audit.pdfUrl)
      return NextResponse.json({ status: 'ready', url: audit.pdfUrl });
    if (audit.pdfStatus === 'queued' || audit.pdfStatus === 'rendering')
      return NextResponse.json({ status: audit.pdfStatus, url: null });
    await prisma.audit.update({
      where: { id },
      data: { pdfStatus: 'queued', pdfRequestedAt: new Date() },
    });
    await enqueuePdf(id);
    return NextResponse.json({ status: 'queued', url: null }, { status: 202 });
  });
}

/** GET /api/audits/:id/pdf — poll PDF status. */
export function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const access = await canManageAudit(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    const audit = await db().audit.findUnique({
      where: { id },
      select: { pdfStatus: true, pdfUrl: true },
    });
    if (!audit) return apiError(404, 'NOT_FOUND', 'Audit not found.');
    return NextResponse.json(
      { status: audit.pdfStatus, url: audit.pdfStatus === 'ready' ? audit.pdfUrl : null },
      { headers: { 'cache-control': 'no-store' } },
    );
  });
}
