import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const FIXTURE_HOST = process.env.E2E_FIXTURE_HOST ?? 'fixture-store.com';
const FIXTURE_PORT = process.env.FIXTURE_PORT ?? '4010';
const STORE_URL = `http://${FIXTURE_HOST}:${FIXTURE_PORT}`;

/** The pack's companion documents and their titles (REPORT_DOCUMENT_TITLES). */
const COMPANIONS = [
  ['roadmap', '30–60–90 Day Growth Roadmap'],
  ['findings', 'Audit Findings'],
  ['experiments', 'Experimentation Backlog'],
  ['technical', 'Technical Results'],
] as const;

/**
 * PRD §10 E2E: submit URL → progress → report (teaser) → share link → print layout → gated PDF.
 * The email-gate → full report → PDF download leg lives in email-gate.spec.ts (needs Supabase).
 */
test.describe('audit flow', () => {
  test('submit a store URL, watch progress and open the report', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/costing your store sales/);

    await page.getByLabel('Store or page URL').fill(STORE_URL);
    await page.getByLabel('Your main market').first().selectOption('US');
    await page.getByRole('button', { name: /run free audit/i }).click();

    // Progress screen
    await expect(page).toHaveURL(/\/audits\/[a-z0-9]+$/);
    await expect(page.getByRole('heading', { name: FIXTURE_HOST })).toBeVisible();
    await expect(page.getByRole('progressbar')).toBeVisible();
    // The pipeline list is shown (unless the audit already finished and redirected).
    await expect(
      page
        .getByRole('main')
        .getByText('Audit pipeline')
        .or(page.getByRole('heading', { name: /top \d+ (issues|sales opportunities)/i })),
    ).toBeVisible();

    // The worker finishes within the 3-minute budget; the page redirects to the report.
    await page.waitForURL(/\/audits\/[a-z0-9]+\/report$/, { timeout: 200_000 });

    // Teaser: scores + top findings + email gate.
    await expect(page.getByRole('heading', { level: 1 })).toContainText(FIXTURE_HOST);
    await expect(page.getByLabel(/overall score/i)).toBeVisible();
    await expect(
      page.getByRole('main').getByText('Product page, cart & checkout, trust and AOV checks'),
    ).toBeVisible();
    const findings = page.getByRole('main').locator('#issues article');
    await expect(findings).toHaveCount(3);
    await expect(page.getByRole('heading', { name: /unlock the full report/i })).toBeVisible();

    // Customers see what to change and a "get this fixed" call to action — never fix steps.
    await expect(findings.first().getByText(/What (to|we’ll) change:/)).toBeVisible();
    await expect(findings.first().getByRole('link', { name: /get this fixed/i })).toBeVisible();
    await expect(findings.first().getByRole('button', { name: /show me how to fix/i })).toHaveCount(
      0,
    );

    // Gated users cannot export a PDF yet (toolbar hidden) — the API also refuses.
    const auditId = page.url().match(/\/audits\/([a-z0-9]+)\/report/)?.[1];
    expect(auditId).toBeTruthy();
    const pdf = await page.request.post(`/api/audits/${auditId}/pdf`);
    expect(pdf.status()).toBe(403);

    // The lead form is present.
    await expect(
      page.getByRole('heading', { name: /hire our shopify cro developer/i }),
    ).toBeVisible();
  });

  test('cached audits are reused within 24h and the share/print pages render', async ({
    page,
    request,
  }) => {
    // This request context has no claim on the previous test's audit, so it must NOT be handed
    // that audit (it could not open the report): a fresh audit is created for it instead.
    const first = await request.post('/api/audits', {
      data: { url: STORE_URL, turnstileToken: 'dev-bypass' },
    });
    expect([200, 201]).toContain(first.status());
    const { auditId } = (await first.json()) as { auditId: string; cached: boolean };
    const body = await waitForAudit(request, auditId);
    expect(body.status).toBe('done');
    expect(body.store.platform).toBe('shopify');

    // Same requester again within 24h: the cached audit (which it can open) is reused.
    const again = await request.post('/api/audits', {
      data: { url: STORE_URL, turnstileToken: 'dev-bypass' },
    });
    expect(again.status()).toBe(200);
    expect(await again.json()).toEqual({ auditId, cached: true });

    // Share link of an audit without a paid owner = free-plan report: top issues + upgrade wall.
    const token = await shareTokenFor(page, auditId);
    await page.goto(`/r/${token}`);
    await expect(page.getByRole('main').getByText(/shared read-only report/i)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /your top \d+ (issues|sales opportunities)/i }),
    ).toBeVisible();
    const shown = await page.getByRole('main').locator('#issues article').count();
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(3);
    await expect(
      page.getByRole('heading', {
        name: /more issues? and the full analysis|unlock the full analysis/i,
      }),
    ).toBeVisible();

    // Print layout: report-ready marker for the PDF job (naming the document it rendered), the
    // report title, and each shown problem with its recommended action.
    await page.goto(`/r/${token}/print`);
    const ready = page.getByRole('main').locator('[data-report-ready="true"]').first();
    await expect(ready).toBeVisible();
    await expect(ready).toHaveAttribute('data-report-document', 'audit');
    await expect(
      page.getByRole('heading', { level: 1, name: 'CRO & Sales Growth Intelligence Audit' }),
    ).toBeVisible();
    await expect(
      page.getByRole('main').getByText('Recommended action', { exact: true }).first(),
    ).toBeVisible();

    // Cover: the worker read the store's declared name and logo from its home page and kept a
    // copy of the logo; the cover embeds that copy (not the store's URL) at its own proportions.
    await expect(page.locator('.pr-pack-store')).toHaveText('Fixture Store');
    const logo = page.locator('img.pr-pack-logo');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('src', /^data:image\/png;base64,/);
    const ratio = await logo.evaluate((img: HTMLImageElement) => {
      const box = img.getBoundingClientRect();
      return box.width / box.height;
    });
    expect(ratio).toBeCloseTo(339 / 60, 0); // the fixture's 339 × 60 wordmark

    // Each companion document of the pack has its own print page, title and marker.
    for (const [document, title] of COMPANIONS) {
      await page.goto(`/r/${token}/print/${document}`);
      await expect(
        page.locator(`[data-report-ready="true"][data-report-document="${document}"]`),
      ).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.locator('.pr-pack-store')).toHaveText('Fixture Store');
    }
  });

  test('rate limit: a 4th anonymous audit from the same IP is refused', async ({ request }) => {
    const urls = [
      'one.example-shop.com',
      'two.example-shop.com',
      'three.example-shop.com',
      'four.example-shop.com',
    ];
    const results: number[] = [];
    for (const url of urls) {
      const res = await request.post('/api/audits', {
        data: { url, turnstileToken: 'dev-bypass' },
      });
      results.push(res.status());
    }
    // The fixture audit above already counted once for this IP, so the limit trips earlier.
    expect(results).toContain(429);
  });
});

interface AuditStatusBody {
  status: string;
  store: { platform: string };
}

/** Poll the progress endpoint until the worker finishes (3-minute job budget). */
async function waitForAudit(request: APIRequestContext, auditId: string): Promise<AuditStatusBody> {
  const deadline = Date.now() + 200_000;
  for (;;) {
    const res = await request.get(`/api/audits/${auditId}`);
    expect(res.ok()).toBe(true);
    const body = (await res.json()) as AuditStatusBody;
    if (body.status === 'done' || body.status === 'failed' || Date.now() > deadline) return body;
    await new Promise((r) => setTimeout(r, 2_000));
  }
}

/** The share token is not exposed in the API; read it from the toolbar's copy link on an unlocked view or via the admin-less fallback: the progress JSON does not include it, so use the DOM of the report page when unlocked. For teaser viewers we fetch it through the print route guard by trying the dashboard… simplest: the e2e stack exposes it through the worker's local storage capture JSON. */
async function shareTokenFor(page: Page, auditId: string): Promise<string> {
  const res = await page.request.get(`/api/e2e/share-token/${auditId}`);
  expect(res.ok(), 'E2E helper route must be enabled (E2E_HELPERS=true)').toBe(true);
  const { shareToken } = (await res.json()) as { shareToken: string };
  return shareToken;
}
