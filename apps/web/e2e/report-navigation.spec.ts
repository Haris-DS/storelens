import { expect, test, type Page } from '@playwright/test';

/**
 * The report menu: every item must show its own section, stay there while evidence pictures load,
 * and highlight the section on screen. Uses the demo report, with a late picture added to every
 * issue card because the demo has none.
 */
const MENU = 'nav[aria-label="Report sections"]:visible';

async function openReport(page: Page) {
  await page.route('**/e2e-evidence.svg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844"/>',
    });
  });
  await page.goto('/demo', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    for (const card of Array.from(document.querySelectorAll('#issues article'))) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = '/e2e-evidence.svg';
      card.append(img);
    }
  });
}

/** The section's distance from the top of the screen, once the page has stopped moving. */
async function restingTop(page: Page, id: string): Promise<number> {
  await page.waitForTimeout(2_200);
  return page.evaluate((i) => document.getElementById(i)!.getBoundingClientRect().top, id);
}

const menuIds = (page: Page) =>
  page
    .locator(`${MENU} a`)
    .evaluateAll((links) => links.map((a) => a.getAttribute('href')!.slice(1)));

test.describe('report menu', () => {
  test('lists the sections in page order, and each one exists', async ({ page }) => {
    await page.goto('/demo');
    const ids = await menuIds(page);
    expect(ids.length).toBeGreaterThan(10);
    const tops = await page.evaluate(
      (all) => all.map((i) => document.getElementById(i)?.getBoundingClientRect().top ?? null),
      ids,
    );
    expect(tops).not.toContain(null);
    expect(tops).toEqual([...tops].sort((a, b) => a! - b!));
  });

  for (const id of ['cro', 'performance', 'measurement'])
    test(`shows and highlights ${id} while pictures are still loading`, async ({ page }) => {
      await openReport(page);
      const item = page.locator(`${MENU} a[href="#${id}"]`);
      await item.click();
      const top = await restingTop(page, id);
      expect(top).toBeGreaterThan(60);
      expect(top).toBeLessThan(160);
      await expect(item).toHaveAttribute('aria-current', 'location');
      await expect(item).toBeInViewport({ ratio: 1 });
      await expect(page.locator(`${MENU} [aria-current]`)).toHaveCount(1);
    });

  test('highlights each section in turn', async ({ page }) => {
    await page.goto('/demo', { waitUntil: 'networkidle' });
    for (const id of await menuIds(page)) {
      const item = page.locator(`${MENU} a[href="#${id}"]`);
      await item.click();
      await expect(item).toHaveAttribute('aria-current', 'location');
      await page.waitForTimeout(200);
      await expect(item).toHaveAttribute('aria-current', 'location');
    }
  });

  test('lets go as soon as the reader scrolls, also with the pointer on the menu', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no wheel');
    await page.goto('/demo', { waitUntil: 'networkidle' });
    await page.locator(`${MENU} a[href="#cro"]`).click();
    const before = await restingTop(page, 'cro');
    await page.mouse.wheel(0, -1_500);
    await expect
      .poll(() => page.evaluate(() => document.getElementById('cro')!.getBoundingClientRect().top))
      .toBeGreaterThan(before + 1_000);
    await expect(page.locator(`${MENU} a[href="#issues"]`)).toHaveAttribute(
      'aria-current',
      'location',
    );
  });

  test('links to an issue show its card below the header, whatever the filter', async ({
    page,
  }) => {
    await page.goto('/demo', { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: /^Passed/ }).click();
    const link = page.locator('#roadmap a[href^="#f-"]').first();
    const id = (await link.getAttribute('href'))!.slice(1);
    await expect(page.locator(`[id="${id}"]`)).toHaveCount(0);
    await link.click();
    await expect(page.locator(`[id="${id}"]`)).toBeVisible();
    const top = await restingTop(page, id);
    expect(top).toBeGreaterThan(64);
    expect(top).toBeLessThan(200);
  });
});
