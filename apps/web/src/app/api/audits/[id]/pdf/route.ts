import { NextResponse } from 'next/server';
import { ReportDocumentSchema, type ReportDocument } from '@storelens/shared';
import { canManageAudit } from '@/lib/access';
import { featuresForOwner } from '@/lib/billing';
import { db } from '@/lib/db';
import { enqueuePdf } from '@/lib/queue';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PdfStatus = 'queued' | 'rendering' | 'ready' | 'failed';

/** `?type=` picks the document of the report pack; none means the full report (as before). */
function documentOf(req: Request): ReportDocument | null {
  const raw = new URL(req.url).searchParams.get('type');
  if (raw === null || raw === '') return 'audit';
  const parsed = ReportDocumentSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * The stored render of exactly this document: the full report lives on the Audit row, each
 * companion in its own (auditId, type) row, so one type can never answer for another.
 */
async function storedPdf(
  auditId: string,
  document: ReportDocument,
): Promise<{ status: PdfStatus | null; url: string | null }> {
  const prisma = db();
  if (document === 'audit') {
    const audit = await prisma.audit.findUnique({
      where: { id: auditId },
      select: { pdfStatus: true, pdfUrl: true },
    });
    return { status: audit?.pdfStatus ?? null, url: audit?.pdfUrl ?? null };
  }
  const row = await prisma.auditDocument.findUnique({
    where: { auditId_type: { auditId, type: document } },
    select: { status: true, url: true },
  });
  return { status: row?.status ?? null, url: row?.url ?? null };
}

/** Stamps a new render request on the document's row; the job carries the same `requestedAt`. */
async function markQueued(auditId: string, document: ReportDocument): Promise<Date> {
  const prisma = db();
  const requestedAt = new Date();
  if (document === 'audit') {
    await prisma.audit.update({
      where: { id: auditId },
      data: { pdfStatus: 'queued', pdfRequestedAt: requestedAt },
    });
    return requestedAt;
  }
  await prisma.auditDocument.upsert({
    where: { auditId_type: { auditId, type: document } },
    create: { auditId, type: document, status: 'queued', requestedAt },
    update: { status: 'queued', requestedAt },
  });
  return requestedAt;
}

/**
 * POST /api/audits/:id/pdf[?type=roadmap|findings|experiments|technical] — request a PDF render
 * of one document (owner/admin; anonymous creators are gated).
 */
export function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const document = documentOf(req);
    if (!document) return apiError(400, 'BAD_REQUEST', 'Unknown report type.');
    const access = await canManageAudit(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    if (access.role === 'creator')
      return apiError(403, 'GATED', 'Unlock the full report with your email to export a PDF.');
    const audit = await db().audit.findUnique({
      where: { id },
      select: { status: true, userId: true },
    });
    if (!audit) return apiError(404, 'NOT_FOUND', 'Audit not found.');
    // PDF export is a plan feature of the audit owner (admins always allowed).
    if (access.role !== 'admin' && !(await featuresForOwner(audit.userId)).pdfExport)
      return apiError(402, 'PLAN_FEATURE', 'PDF export is available on paid plans.');
    if (audit.status !== 'done')
      return apiError(409, 'NOT_READY', 'The audit has not finished yet.');
    const pdf = await storedPdf(id, document);
    if (pdf.status === 'ready' && pdf.url)
      return NextResponse.json({ type: document, status: 'ready', url: pdf.url });
    if (pdf.status === 'queued' || pdf.status === 'rendering')
      return NextResponse.json({ type: document, status: pdf.status, url: null });
    const requestedAt = await markQueued(id, document);
    await enqueuePdf(id, document, requestedAt);
    return NextResponse.json({ type: document, status: 'queued', url: null }, { status: 202 });
  });
}

/** GET /api/audits/:id/pdf[?type=…] — poll one document's PDF status. */
export function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const document = documentOf(req);
    if (!document) return apiError(400, 'BAD_REQUEST', 'Unknown report type.');
    const access = await canManageAudit(id);
    if (!access.allowed) return apiError(access.status, access.code, access.message);
    const audit = await db().audit.findUnique({ where: { id }, select: { id: true } });
    if (!audit) return apiError(404, 'NOT_FOUND', 'Audit not found.');
    const pdf = await storedPdf(id, document);
    return NextResponse.json(
      { type: document, status: pdf.status, url: pdf.status === 'ready' ? pdf.url : null },
      { headers: { 'cache-control': 'no-store' } },
    );
  });
}
