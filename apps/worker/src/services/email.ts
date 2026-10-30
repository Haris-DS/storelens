import type { Env } from '../env.js';

export interface ReportReadyEmail {
  env: Env;
  to: string;
  auditId: string;
  storeDomain: string;
  shareToken: string;
}

/** Report-ready email via Resend. Implemented with the email templates in the next commit. */
export async function sendReportReadyEmail(_input: ReportReadyEmail): Promise<void> {
  // no-op until the email service lands
}
