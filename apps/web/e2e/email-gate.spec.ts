import { expect, test } from '@playwright/test';

const FIXTURE_HOST = process.env.E2E_FIXTURE_HOST ?? 'fixture-store.com';
const FIXTURE_PORT = process.env.FIXTURE_PORT ?? '4010';
const STORE_URL = `http://${FIXTURE_HOST}:${FIXTURE_PORT}`;
/** Mailpit (Supabase local stack) API, e.g. http://127.0.0.1:54324 */
const MAILPIT = process.env.E2E_MAILPIT_URL;

/**
 * PRD §10: email gate → magic link → full report → PDF. Requires the Supabase local stack
 * (`supabase start`) so the magic link can be read from Mailpit; skipped otherwise.
 */
test.describe('email gate', () => {
  test.skip(!MAILPIT, 'Set E2E_MAILPIT_URL (Supabase local stack) to run the email-gate flow.');

  test('unlocks the full report and exports a PDF', async ({ page, request }) => {
    const email = `owner+${Date.now()}@e2e.storelens.test`;

    // Ensure an audit exists (cached from the audit-flow spec, or create one now).
    const created = await request.post('/api/audits', {
      data: { url: STORE_URL, turnstileToken: 'dev-bypass' },
    });
    const { auditId } = (await created.json()) as { auditId: string };
    await page.goto(`/audits/${auditId}`);
    await page.waitForURL(/\/report$/, { timeout: 200_000 });

    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: /email me the full report/i }).click();
    await expect(page.getByRole('main').getByText(/check your inbox/i)).toBeVisible();

    // Read the magic link from Mailpit.
    const link = await pollForLink(MAILPIT!, email);
    await page.goto(link);
    await page.waitForURL(/\/report$/, { timeout: 60_000 });

    // Full report: toolbar visible, more than the 3 teaser findings, checklist buttons present.
    await expect(page.getByRole('button', { name: /copy share link/i })).toBeVisible();
    expect(await page.getByRole('main').locator('article').count()).toBeGreaterThan(3);
    await expect(page.getByRole('radiogroup', { name: 'Progress' }).first()).toBeVisible();

    // Checklist persists.
    await page
      .getByRole('radiogroup', { name: 'Progress' })
      .first()
      .getByRole('radio', { name: 'Done' })
      .click();
    await page.reload();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Progress' })
        .first()
        .getByRole('radio', { name: 'Done' }),
    ).toHaveAttribute('aria-checked', 'true');

    // PDF export round-trips through the worker.
    await page.getByRole('button', { name: /export pdf/i }).click();
    const download = page.getByRole('link', { name: /download pdf/i });
    await expect(download).toBeVisible({ timeout: 120_000 });
    const href = await download.getAttribute('href');
    expect(href).toBeTruthy();
    const pdf = await request.get(href!);
    expect(pdf.ok()).toBe(true);
    expect(pdf.headers()['content-type']).toContain('pdf');
  });
});

async function pollForLink(mailpit: string, to: string): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    const list = await fetch(
      `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
    ).then((r) => r.json() as Promise<{ messages: Array<{ ID: string }> }>);
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = await fetch(`${mailpit}/api/v1/message/${id}`).then(
        (r) => r.json() as Promise<{ Text: string; HTML: string }>,
      );
      const m = /https?:\/\/[^\s"<>]+/.exec(msg.Text || msg.HTML);
      if (m) return m[0].replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`No magic link email for ${to}`);
}
