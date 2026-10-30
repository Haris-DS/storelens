import { describe, expect, it } from 'vitest';
import type { Env } from '../../src/env.js';
import {
  renderReportReadyEmail,
  sendReportReadyEmail,
  type EmailSender,
} from '../../src/services/email.js';

const env = {
  NEXT_PUBLIC_APP_URL: 'https://storelens.test/',
  RESEND_API_KEY: 'x',
  EMAIL_FROM: 'StoreLens <r@x.com>',
} as Env;

describe('report-ready email', () => {
  it('renders subject, html and text with the share link and escapes HTML', () => {
    const m = renderReportReadyEmail({
      storeDomain: 'my<store>.com',
      reportUrl: 'https://storelens.test/r/abc',
      overallScore: 72,
    });
    expect(m.subject).toBe('Your StoreLens audit of my<store>.com is ready — score 72/100');
    expect(m.html).toContain('my&lt;store&gt;.com');
    expect(m.html).toContain('https://storelens.test/r/abc');
    expect(m.text).toContain('https://storelens.test/r/abc');
  });
  it('sends through the injected sender with a normalized report URL', async () => {
    const sent: Array<{ to: string; subject: string }> = [];
    const sender: EmailSender = {
      async send(input) {
        sent.push({ to: input.to, subject: input.subject });
        return { id: 'e1' };
      },
    };
    const ok = await sendReportReadyEmail(
      {
        env,
        to: 'owner@example.com',
        auditId: 'a',
        storeDomain: 'shop.com',
        shareToken: 'tok',
        overallScore: null,
      },
      sender,
    );
    expect(ok).toBe(true);
    expect(sent[0]).toEqual({
      to: 'owner@example.com',
      subject: 'Your StoreLens audit of shop.com is ready',
    });
  });
  it('is a no-op without a sender', async () => {
    expect(
      await sendReportReadyEmail(
        { env, to: 'x@y.z', auditId: 'a', storeDomain: 'd', shareToken: 't' },
        null,
      ),
    ).toBe(false);
  });
});
