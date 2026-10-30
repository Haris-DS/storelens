import { Resend } from 'resend';
import type { Env } from '../env.js';
import { logger } from '../logger.js';

export interface ReportReadyEmail {
  env: Env;
  to: string;
  auditId: string;
  storeDomain: string;
  shareToken: string;
  overallScore?: number | null;
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

/** Report-ready template (plain, email-client-safe HTML + text alternative). */
export function renderReportReadyEmail(input: {
  storeDomain: string;
  reportUrl: string;
  overallScore?: number | null;
}): { subject: string; html: string; text: string } {
  const store = escapeHtml(input.storeDomain);
  const score = typeof input.overallScore === 'number' ? ` — score ${input.overallScore}/100` : '';
  const subject = `Your StoreLens audit of ${input.storeDomain} is ready${score}`;
  const text = `Your conversion audit of ${input.storeDomain} is ready.\n\nOpen your report: ${input.reportUrl}\n\nThe report lists what to fix first, with evidence and step-by-step Shopify instructions.\n\n— StoreLens`;
  const html = `<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;line-height:1.5;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">Your audit of ${store} is ready${escapeHtml(score)}</h1>
<p>We crawled your store on mobile and desktop and checked it against ${'41'} conversion and average-order-value best practices.</p>
<p><a href="${input.reportUrl}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600">Open your report</a></p>
<p style="color:#555;font-size:14px">Every finding comes with evidence and step-by-step instructions written for store owners. If you’d rather have our team implement the fixes, there’s a button for that in the report.</p>
<p style="color:#888;font-size:12px">Link not working? Copy this address: ${input.reportUrl}</p>
</body></html>`;
  return { subject, html, text };
}

export interface EmailSender {
  send(input: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{ id: string | null }>;
}

export function createEmailSender(env: Env): EmailSender | null {
  if (!env.RESEND_API_KEY) return null;
  const resend = new Resend(env.RESEND_API_KEY);
  return {
    async send(input) {
      const { data, error } = await resend.emails.send({
        from: env.EMAIL_FROM,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      });
      if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
      return { id: data?.id ?? null };
    },
  };
}

/** Send the "report ready" email (PRD §2.3 step 10). No-op when Resend is not configured. */
export async function sendReportReadyEmail(
  input: ReportReadyEmail,
  sender: EmailSender | null = createEmailSender(input.env),
): Promise<boolean> {
  if (!sender) {
    logger.info({ auditId: input.auditId }, 'RESEND_API_KEY not set; skipping report-ready email');
    return false;
  }
  const reportUrl = `${input.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/r/${input.shareToken}`;
  const message = renderReportReadyEmail({
    storeDomain: input.storeDomain,
    reportUrl,
    overallScore: input.overallScore,
  });
  const result = await sender.send({ to: input.to, ...message });
  logger.info({ auditId: input.auditId, emailId: result.id }, 'report-ready email sent');
  return true;
}
