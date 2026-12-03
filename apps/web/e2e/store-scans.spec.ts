import { expect, test } from '@playwright/test';

/** Store scans are for signed-in users only (the e2e stack has no Supabase session). */
test.describe('store scans', () => {
  test('the scan API refuses anonymous requests', async ({ request }) => {
    const res = await request.post('/api/scans', { data: { url: 'fixture-store.com' } });
    expect(res.status()).toBe(401);
    const csv = await request.get('/api/scans/does-not-exist/csv');
    expect(csv.status()).toBe(401);
  });

  test('the scans page asks visitors to sign in', async ({ page }) => {
    await page.goto('/account/scans');
    await expect(page).not.toHaveURL(/\/account\/scans$/);
  });
});
