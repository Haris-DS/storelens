import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Responsive layout guard: no page may scroll sideways or show content past the screen edge at
 * any supported width, and the header menu must be opaque, on screen and close when it should.
 *
 * Widths are CSS pixels (phones 320–430, tablets 600–1024, laptops and desktops 1280–2560).
 * One page load per page and device class; the viewport is then resized in place.
 */
const PHONE_WIDTHS = [320, 360, 375, 390, 414, 430, 600];
const WIDE_WIDTHS = [768, 820, 1024, 1280, 1366, 1440, 1512, 1600, 1920, 2560];

const PUBLIC_PAGES = [
  '/',
  '/pricing',
  '/demo',
  '/login',
  '/login?mode=signup',
  '/privacy',
  '/terms',
  '/bot',
  '/tools/shopify-theme-detector',
];
/** Behind feature flags: skipped (and reported as skipped) where the flags are off. */
const DASHBOARD_PAGES = ['/app/demo', '/app/demo/analytics', '/app/demo/demographics'];

/** Sub-pixel rounding and the intentionally tilted marquee strip stay within this. */
const TOLERANCE_PX = 2;

interface Escape {
  element: string;
  left: number;
  right: number;
}

/** Elements drawn past the left or right edge of the viewport and not clipped by a container. */
function findEscapes(page: Page): Promise<{ docOverflow: number; escapes: Escape[] }> {
  return page.evaluate((tolerance) => {
    const root = document.documentElement;
    const vw = root.clientWidth;
    const inside = (r: DOMRect) => r.left >= -tolerance && r.right <= vw + tolerance;
    const clipsX = (el: Element) => {
      const s = getComputedStyle(el);
      return s.overflowX !== 'visible' || s.contain.includes('paint');
    };
    const describe = (el: Element) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/) : [];
      const id = el.id ? `#${el.id}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls.length ? `.${cls.slice(0, 6).join('.')}` : ''}`;
    };
    const escapes: Escape[] = [];
    const reported = new Set<Element>();
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || inside(r)) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
      // Visually hidden helpers (sr-only) are clipped to nothing.
      if (s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)') continue;
      let contained = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (reported.has(a)) {
          contained = true; // only the outermost offender is reported
          break;
        }
        if (clipsX(a) && inside(a.getBoundingClientRect())) {
          contained = true;
          break;
        }
      }
      if (contained) continue;
      reported.add(el);
      escapes.push({ element: describe(el), left: Math.round(r.left), right: Math.round(r.right) });
    }
    // The header row must fit inside its own padding (its items sat in the right padding at 320px).
    const row = document.querySelector('header.site > div');
    if (row) {
      const limit =
        row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
      const last = Array.from(row.children).at(-1)?.getBoundingClientRect();
      if (last && last.right > limit + tolerance)
        escapes.push({
          element: 'header row (items past its padding)',
          left: 0,
          right: Math.round(last.right),
        });
    }
    return { docOverflow: root.scrollWidth - root.clientWidth, escapes };
  }, TOLERANCE_PX);
}

/**
 * Measure once the layout has settled after a resize: charts re-measure their container with a
 * ResizeObserver and re-render a frame or two later.
 */
async function settledEscapes(page: Page) {
  let last = '';
  for (let i = 0; i < 15; i++) {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
    );
    const result = await findEscapes(page);
    const key = JSON.stringify(result);
    if (key === last) return result;
    last = key;
    await page.waitForTimeout(100);
  }
  return JSON.parse(last) as Awaited<ReturnType<typeof findEscapes>>;
}

async function openPage(browser: Browser, path: string, phone: boolean) {
  const context = await browser.newContext({
    viewport: { width: phone ? 375 : 1280, height: phone ? 740 : 800 },
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const res = await page.goto(path, { waitUntil: 'load' });
  return { context, page, status: res?.status() ?? 0 };
}

async function checkWidths(browser: Browser, path: string) {
  const problems: string[] = [];
  for (const [phone, widths] of [
    [true, PHONE_WIDTHS],
    [false, WIDE_WIDTHS],
  ] as const) {
    const { context, page, status } = await openPage(browser, path, phone);
    try {
      if (status === 404 && DASHBOARD_PAGES.includes(path)) return { skipped: true, problems };
      expect(status, `${path} should load`).toBeLessThan(400);
      for (const width of widths) {
        await page.setViewportSize({ width, height: phone ? 740 : 800 });
        const { docOverflow, escapes } = await settledEscapes(page);
        if (docOverflow > 1)
          problems.push(`${path} @${width}px: page scrolls ${docOverflow}px sideways`);
        for (const e of escapes)
          problems.push(`${path} @${width}px: ${e.element} spans ${e.left}..${e.right}px`);
      }
    } finally {
      await context.close();
    }
  }
  return { skipped: false, problems };
}

test.describe('responsive layout', () => {
  // The matrix sets its own viewports, so it runs once (in the desktop project).
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'the viewport matrix runs in one project');
  });

  for (const path of PUBLIC_PAGES) {
    test(`no sideways overflow on ${path}`, async ({ browser }) => {
      const { problems } = await checkWidths(browser, path);
      expect(problems, problems.join('\n')).toEqual([]);
    });
  }

  for (const path of DASHBOARD_PAGES) {
    test(`no sideways overflow on ${path}`, async ({ browser }) => {
      const { skipped, problems } = await checkWidths(browser, path);
      test.skip(skipped, 'dashboard feature flags are off in this environment');
      expect(problems, problems.join('\n')).toEqual([]);
    });
  }

  test('the header menu is opaque, on screen and closes after use', async ({ browser }) => {
    const { context, page } = await openPage(browser, '/', true);
    try {
      for (const { width, height } of [
        { width: 320, height: 568 },
        { width: 375, height: 667 },
        { width: 568, height: 320 },
      ]) {
        await page.setViewportSize({ width, height });
        const toggle = page.getByLabel('Menu', { exact: true });
        const menu = page.getByRole('navigation', { name: 'Mobile' });

        await toggle.click();
        await expect(menu).toBeVisible();
        const box = await menu.evaluate((el) => {
          const r = el.getBoundingClientRect();
          // "rgb(r g b)" or "rgba(r, g, b, a)": a fourth number is the alpha.
          const alpha = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.[3];
          const last = el.lastElementChild?.getBoundingClientRect();
          return {
            left: r.left,
            right: r.right,
            bottom: r.bottom,
            alpha: Number(alpha ?? 1),
            // The last item ("Run free audit") is visible without scrolling inside the menu.
            lastItemVisible: !!last && last.bottom <= r.bottom + 1,
          };
        });
        // Opaque, and wholly on screen (a menu taller than the screen scrolls inside itself).
        expect(box.alpha, `menu background alpha at ${width}x${height}`).toBe(1);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
        expect(box.bottom).toBeLessThanOrEqual(height);
        expect(box.lastItemVisible, `last menu item visible at ${width}x${height}`).toBe(true);

        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
      }

      // Following a link closes the menu (the header persists across client-side navigation).
      await page.setViewportSize({ width: 375, height: 667 });
      await page.getByLabel('Menu', { exact: true }).click();
      await page
        .getByRole('navigation', { name: 'Mobile' })
        .getByRole('link', { name: 'Pricing' })
        .click();
      await expect(page).toHaveURL(/\/pricing$/);
      await expect(page.getByRole('navigation', { name: 'Mobile' })).toBeHidden();
    } finally {
      await context.close();
    }
  });

  test('form fields keep 16px text on touch screens (no iOS zoom on focus)', async ({
    browser,
  }) => {
    const { context, page } = await openPage(browser, '/', true);
    try {
      for (const { width, height } of [
        { width: 375, height: 667 },
        { width: 667, height: 375 },
      ]) {
        await page.setViewportSize({ width, height });
        for (const id of ['#store-url', '#store-market']) {
          const size = await page
            .locator(id)
            .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
          expect(size, `${id} font size at ${width}x${height}`).toBeGreaterThanOrEqual(16);
        }
      }
    } finally {
      await context.close();
    }
  });
});
