import { NextResponse } from 'next/server';
import { LeadInputSchema } from '@storelens/shared';
import { db } from '@/lib/db';
import { sendLeadNotification } from '@/lib/email';
import { ApiError, handle, ipHashFor, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LEADS_PER_IP_PER_DAY = 5;

/** POST /api/leads — "Get this done for you" (PRD §6). Honeypot + per-IP cap + admin email. */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const input = await parseBody(req, LeadInputSchema);
    const prisma = db();

    // Light abuse control: the lead form has no captcha; cap submissions per IP per day.
    const ipHash = ipHashFor(req);
    if (ipHash) {
      const since = new Date(Date.now() - 24 * 3600 * 1000);
      // Counted by the *submitter's* IP (stored on the lead), whether or not an audit is attached.
      const recent = await prisma.lead.count({
        where: { createdAt: { gte: since }, ipHash },
      });
      if (recent >= LEADS_PER_IP_PER_DAY)
        throw new ApiError(
          429,
          'RATE_LIMITED',
          'You have already sent several requests today. We will be in touch.',
        );
    }

    const audit = input.auditId
      ? await prisma.audit.findUnique({
          where: { id: input.auditId },
          select: { id: true, overallScore: true, store: { select: { domain: true } } },
        })
      : null;

    const lead = await prisma.lead.create({
      data: {
        auditId: audit?.id ?? null,
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        budgetRange: input.budgetRange ?? null,
        message: input.message ?? null,
        source: audit ? 'report' : (input.source ?? 'landing'),
        ipHash,
      },
    });

    const notified = await sendLeadNotification({
      leadId: lead.id,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      budgetRange: input.budgetRange ?? null,
      message: lead.message,
      storeDomain: audit?.store.domain ?? null,
      auditId: audit?.id ?? null,
      overallScore: audit?.overallScore ?? null,
    }).catch(() => false);
    if (notified)
      await prisma.lead.update({ where: { id: lead.id }, data: { notifiedAt: new Date() } });

    return NextResponse.json({ ok: true, leadId: lead.id }, { status: 201 });
  });
}
