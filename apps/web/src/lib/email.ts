import 'server-only';
import { Resend } from 'resend';
import { BUDGET_RANGE_LABELS, type BudgetRange } from '@storelens/shared';
import { env } from './env';

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

export interface LeadNotification {
  leadId: string;
  name: string;
  email: string;
  phone: string | null;
  budgetRange: BudgetRange | null;
  message: string | null;
  storeDomain: string | null;
  auditId: string | null;
  overallScore: number | null;
}

/** Admin notification for a new lead (PRD §6). No-op when Resend / ADMIN_NOTIFY_EMAIL are not configured. */
export async function sendLeadNotification(lead: LeadNotification): Promise<boolean> {
  const e = env();
  if (!e.RESEND_API_KEY || !e.ADMIN_NOTIFY_EMAIL) {
    console.warn('[leads] email not configured; lead stored only', { leadId: lead.leadId });
    return false;
  }
  const resend = new Resend(e.RESEND_API_KEY);
  const adminUrl = `${e.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/admin/leads`;
  const reportUrl = lead.auditId
    ? `${e.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/audits/${lead.auditId}/report`
    : null;
  const rows: Array<[string, string | null]> = [
    ['Name', lead.name],
    ['Email', lead.email],
    ['Phone / WhatsApp', lead.phone],
    ['Budget', lead.budgetRange ? BUDGET_RANGE_LABELS[lead.budgetRange] : null],
    ['Store', lead.storeDomain],
    ['Audit score', lead.overallScore !== null ? `${lead.overallScore}/100` : null],
    ['Message', lead.message],
  ];
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;padding:24px">
<h1 style="font-size:18px">New StoreLens lead${lead.storeDomain ? ` — ${escapeHtml(lead.storeDomain)}` : ''}</h1>
<table style="border-collapse:collapse;font-size:14px">${rows
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#666">${k}</td><td style="padding:4px 0">${escapeHtml(v ?? '')}</td></tr>`,
    )
    .join('')}</table>
<p style="margin-top:16px"><a href="${adminUrl}">Open leads in admin</a>${reportUrl ? ` · <a href="${reportUrl}">View the report</a>` : ''}</p>
</body></html>`;
  const text = rows
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  const { error } = await resend.emails.send({
    from: e.EMAIL_FROM,
    to: e.ADMIN_NOTIFY_EMAIL,
    replyTo: lead.email,
    subject: `New lead: ${lead.name}${lead.storeDomain ? ` (${lead.storeDomain})` : ''}`,
    html,
    text,
  });
  if (error) {
    console.error('[leads] notification failed', error);
    return false;
  }
  return true;
}
