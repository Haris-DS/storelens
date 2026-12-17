import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pino from 'pino';
import { getCheck, unusablePageReason } from '@storelens/checks';
import {
  buildContext,
  GENERIC_PLATFORM,
  homePage,
  packPickerFixtureProduct,
  startFixtureStore,
  type FixtureStore,
} from '@storelens/checks/testing';
import { launchAuditBrowser, type AuditBrowser } from '../../src/browser/manager';
import { capturePage } from '../../src/browser/capture';
import { tryOneTimePurchase } from '../../src/browser/shopify-cart';
import { RequestThrottle, SafeHttpClient } from '../../src/net/http';
import { DnsGuard } from '../../src/net/ssrf';
import { captureAll } from '../../src/pipeline/steps/capture-all';
import { detectPlatform, hasShopifyHints } from '../../src/pipeline/steps/detect-platform';
import { discoverPages } from '../../src/pipeline/steps/discover-pages';
import { loadRobotsPolicy } from '../../src/services/robots';
import { LocalStorage } from '../../src/services/storage';

const log = pino({ level: 'silent' });

/**
 * Real Chromium against the local fixture store. The DnsGuard allows private addresses here
 * (test-only) because the fixture listens on 127.0.0.1; all other SSRF logic stays active.
 */
let store: FixtureStore;
let browser: AuditBrowser;
let dir: string;
let storage: LocalStorage;
const guard = new DnsGuard({ allowPrivate: true, lookup: async () => ['127.0.0.1'] });

beforeAll(async () => {
  store = await startFixtureStore({
    cartDrawer: true,
    product: { stickyAtc: true, ratingNearTitle: true },
    cart: { freeShippingBar: true },
  });
  dir = await mkdtemp(path.join(os.tmpdir(), 'storelens-capture-'));
  storage = new LocalStorage(dir, 'https://assets.test');
  browser = await launchAuditBrowser({
    guard,
    botToken: 'StoreLensBot/1.0 (+https://storelens.test/bot)',
    pinnedHosts: [],
    log,
  });
});

afterAll(async () => {
  await browser?.close();
  await store?.close();
  await rm(dir, { recursive: true, force: true });
});

describe('capturePage', () => {
  it('captures screenshots, DOM snapshot, console errors and resources for a page', async () => {
    const context = await browser.newContext('mobile');
    try {
      const result = await capturePage({
        context,
        url: `${store.origin}/products/everyday-blue-hoodie`,
        pageType: 'product',
        device: 'mobile',
        auditId: 'audit_test',
        storeHostname: '127.0.0.1',
        storage,
        log,
        deadline: Date.now() + 60_000,
      });
      const { capture } = result;
      expect(capture.httpStatus).toBe(200);
      expect(capture.dom.hasProductForm).toBe(true);
      expect(capture.dom.viewport).toEqual({ width: 390, height: 844 });
      expect(capture.dom.shopify?.theme?.name).toBe('Dawn');
      expect(capture.screenshots.fullPage?.url).toMatch(
        /^https:\/\/assets\.test\/audits\/audit_test\/product-mobile-full-/,
      );
      expect(capture.screenshots.aboveFold?.width).toBe(780); // 390 css px × dpr 2
      expect(capture.resources.requestCount).toBeGreaterThan(0);
      expect(result.artifacts.fullPagePng).toBeInstanceOf(Buffer);
      expect(result.artifacts.scale).toBe(2);
      // The browser identifies itself.
      expect(store.requests.find((r) => r.path.startsWith('/products/'))?.userAgent).toContain(
        'StoreLensBot/1.0',
      );
      await result.page.close();
    } finally {
      await context.close();
    }
  });
});

/** A store behind a bot check that the browser passes after a moment (like Cloudflare's). */
async function startChallengeStore(): Promise<{ origin: string; close(): Promise<void> }> {
  const server = createServer((req, res) => {
    if (req.url !== '/') {
      res.writeHead(404).end();
      return;
    }
    if (/(?:^|;\s*)cleared=1/.test(req.headers.cookie ?? '')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(homePage());
      return;
    }
    res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      '<html><head><title>Just a moment...</title></head><body><p>Checking your browser before accessing the store.</p><script>setTimeout(function () { document.cookie = "cleared=1; path=/"; location.reload(); }, 300);</script></body></html>',
    );
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

describe('capturePage: what was really captured', () => {
  const capture = async (
    url: string,
    extra: { watchPopupsMs?: number; deadline?: number } = {},
  ) => {
    const context = await browser.newContext('mobile');
    try {
      const result = await capturePage({
        context,
        url,
        pageType: 'home',
        device: 'mobile',
        auditId: 'audit_status',
        storeHostname: '127.0.0.1',
        storage,
        log,
        deadline: Date.now() + 60_000,
        ...extra,
      });
      await result.page.close();
      return result.capture;
    } finally {
      await context.close();
    }
  };

  it('records the status of the page it captured after a bot check reloads into the store', async () => {
    const challenge = await startChallengeStore();
    try {
      const page = await capture(`${challenge.origin}/`);
      // goto() saw the challenge's 503; the captured document is the store's 200 page.
      expect(page.dom.title).not.toContain('Just a moment');
      expect(page.httpStatus).toBe(200);
      expect(unusablePageReason(page)).toBeNull();
    } finally {
      await challenge.close();
    }
  });

  it('flags a page that stays on a bot check', async () => {
    const blocked = await startFixtureStore({ botProtected: true });
    try {
      const page = await capture(`${blocked.origin}/`);
      expect(page.httpStatus).toBe(403);
      expect(unusablePageReason(page)).toContain('bot check');
    } finally {
      await blocked.close();
    }
  });

  it('reports how long popups were actually watched, not how long we meant to', async () => {
    // Only ~6s are left before the crawl's 10s safety margin: the 8s watch is cut short.
    const page = await capture(`${store.origin}/`, {
      watchPopupsMs: 8_000,
      deadline: Date.now() + 16_000,
    });
    const report = page.overlays!;
    expect(report.watchedMs).toBeGreaterThan(0);
    expect(report.watchedMs).toBeLessThan(8_000);
    expect(report.firstLookMs).toBeGreaterThan(0);
    expect(report.firstLookMs).toBeLessThanOrEqual(report.watchedMs);
  });
});

describe('captureAll (Shopify flow)', () => {
  it('discovers pages, captures both devices, adds to cart, detects the drawer and captures /cart', async () => {
    const http = new SafeHttpClient(
      guard,
      'Mozilla/5.0 (compatible; StoreLensBot/1.0; +https://storelens.test/bot)',
    );
    const throttle = new RequestThrottle(0);
    try {
      const home = await http.fetch(`${store.origin}/`);
      expect(hasShopifyHints(home)).toBe(true);
      const platform = detectPlatform({
        html: home,
        productsJson: await http.fetch(`${store.origin}/products.json?limit=1`),
        cartJs: await http.fetch(`${store.origin}/cart.js`),
      });
      expect(platform.platform).toBe('shopify');

      const robots = await loadRobotsPolicy(store.origin, http, 'StoreLensBot');
      expect(robots.loaded).toBe(true);

      const pages = await discoverPages({
        origin: store.origin,
        homepageHtml: home.body,
        platform,
        robots,
        http,
        throttle: () => throttle.wait(),
      });
      expect(pages.product).toBe(`${store.origin}/products/everyday-blue-hoodie`);
      expect(pages.productHandle).toBe('everyday-blue-hoodie');

      const progress: string[] = [];
      const result = await captureAll({
        auditId: 'audit_flow',
        browser,
        pages,
        platform,
        robots,
        storage,
        throttle,
        storeHostname: '127.0.0.1',
        log,
        deadline: Date.now() + 90_000,
        onProgress: (m) => progress.push(m),
      });

      const kinds = result.captures.map((c) => `${c.pageType}:${c.device}`).sort();
      expect(kinds).toEqual(
        [
          'home:mobile',
          'collection:mobile',
          'product:mobile',
          'cart_drawer:mobile',
          'cart:mobile',
          'home:desktop',
          'collection:desktop',
          'product:desktop',
          'cart_drawer:desktop',
          'cart:desktop',
        ].sort(),
      );
      const pdp = result.captures.find((c) => c.pageType === 'product' && c.device === 'mobile');
      expect(pdp?.product?.title).toBe('Everyday Blue Hoodie');
      expect(pdp?.product?.unavailableVariantCount).toBe(1);

      const drawer = result.captures.find(
        (c) => c.pageType === 'cart_drawer' && c.device === 'mobile',
      );
      expect(drawer?.drawerOpened).toBe(true);
      expect(drawer?.dom.html).toContain('cart-drawer');

      // What the add-to-cart click put in the cart is kept with the drawer capture.
      expect(drawer?.cart?.itemCount).toBeGreaterThanOrEqual(1);

      const cart = result.captures.find((c) => c.pageType === 'cart' && c.device === 'mobile');
      expect(cart?.cart?.itemCount).toBeGreaterThanOrEqual(1);
      expect(cart?.addedToCart).toBe(true);
      expect(cart?.cart?.currency).toBe('USD');

      expect(result.skipped).toEqual([]);
      expect(progress.some((p) => /cart drawer/.test(p))).toBe(true);
      // Never touches checkout.
      expect(store.requests.some((r) => r.path.startsWith('/checkout'))).toBe(false);
    } finally {
      await http.close();
    }
  }, 120_000);
});

describe('what the purchase button submits', () => {
  const PLAN = '690030';

  it.each([
    ['plan', 'pass', 'Shoppers can switch from the subscription to a one-time purchase.'],
    ['one-time', 'fail', 'One-time purchase is selected, but Add to cart starts a subscription.'],
  ] as const)(
    'reads the cart, then taps the one-time option (%s selected): %s',
    async (selected, status, summary) => {
      const shop = await startFixtureStore({
        cartDrawer: true,
        extraProducts: [packPickerFixtureProduct({ buyingOptions: { script: 'works', selected } })],
      });
      try {
        const { captures } = await captureAll({
          auditId: 'audit_plans',
          browser,
          pages: {
            home: `${shop.origin}/`,
            collection: null,
            product: `${shop.origin}/products/magnesium-glycinate`,
            productHandle: 'magnesium-glycinate',
            cart: `${shop.origin}/cart`,
            notes: [],
          },
          platform: { ...GENERIC_PLATFORM, platform: 'shopify' },
          robots: { canFetch: () => true, loaded: true, homepageDisallowed: false },
          storage,
          throttle: new RequestThrottle(0),
          storeHostname: '127.0.0.1',
          log,
          deadline: Date.now() + 90_000,
        });
        for (const device of ['mobile', 'desktop']) {
          const of = (type: string) =>
            captures.find((c) => c.pageType === type && c.device === device);
          // The cart was filled by the page as it opened, before the trial changed its selection.
          expect(of('cart_drawer')?.cart?.items).toEqual([
            {
              title: 'Magnesium Glycinate 400 mg',
              price: 2895,
              quantity: 1,
              productId: 4100,
              variantId: 41001,
              handle: 'magnesium-glycinate',
              sellingPlan: { id: PLAN, name: 'Deliver every 30 days', recurring: true },
            },
          ]);
          expect(of('product')?.oneTimeTrial).toEqual({
            label: 'One-time purchase',
            plansBefore: [PLAN],
            plansAfter: [''],
            selected: selected === 'one-time',
            reacted: expect.any(Boolean),
          });
        }
        const verdict = getCheck('pdp.subscribe_and_save')?.evaluate?.(buildContext(captures));
        expect(verdict).toMatchObject({ status, summary });
        expect(shop.requests.some((r) => r.path.startsWith('/checkout'))).toBe(false);
      } finally {
        await shop.close();
      }
    },
    120_000,
  );

  const trialOn = async (options: string, plan = PLAN) => {
    const context = await browser.newContext('mobile');
    try {
      const page = await context.newPage();
      await page.setContent(
        `<main>${options}<form action="/cart/add" onsubmit="window.sent = true; return false"><input type="hidden" name="selling_plan" value="${plan}"><button type="submit">Add to cart</button>INSIDE</form></main>`.replace(
          'INSIDE',
          '<button>Buy once</button>',
        ),
      );
      const trial = await tryOneTimePurchase(page);
      const left = await page.evaluate(() => ({
        sent: (window as Window & { sent?: boolean }).sent === true,
        hash: location.hash,
      }));
      // Nothing was bought and no link was followed.
      expect(left).toEqual({ sent: false, hash: '' });
      return trial;
    } finally {
      await context.close();
    }
  };

  it('sees that plain text does not react', async () => {
    expect(await trialOn('<p>One-time purchase</p>')).toEqual({
      label: 'One-time purchase',
      plansBefore: [PLAN],
      plansAfter: [PLAN],
      selected: false,
      reacted: false,
    });
  });

  const clears = 'onclick="document.forms[0].selling_plan.value = \'\'"';
  it.each([
    [
      'a radio button',
      (on: string) =>
        `<label ${clears}><input type="radio" name="b" ${on && 'checked'}> One-time purchase</label><label><input type="radio" name="b" ${on ? '' : 'checked'}> Best value</label>`,
    ],
    [
      'a radio button with a label beside it',
      (on: string) =>
        `<div><input type="radio" name="b" id="once" ${on && 'checked'}><label for="once" ${clears}>One-time purchase</label></div><div><input type="radio" name="b" id="plan"><label for="plan">Best value</label></div>`,
    ],
    [
      'a button with a state',
      (on: string) =>
        `<button type="button" aria-pressed="${on ? 'true' : 'false'}" ${clears}>One-time purchase</button><button type="button">Best value</button>`,
    ],
    [
      'a box with a class',
      (on: string) =>
        `<div class="box ${on && 'is-active'}" ${clears}><b>One-time purchase</b> <i>$28.95</i></div><div class="box ${on ? '' : 'is-active'}">Best value</div>`,
    ],
    [
      'a select',
      (on: string) =>
        `<select onchange="document.forms[0].selling_plan.value = this.value"><option value="690030">Best value</option><option value="" ${on && 'selected'}>One-time purchase</option></select>`,
    ],
  ])('tells whether %s was selected before the tap', async (_case, options) => {
    for (const on of ['on', '']) {
      expect(await trialOn(options(on))).toMatchObject({
        label: 'One-time purchase',
        plansBefore: [PLAN],
        plansAfter: [''],
        selected: on === 'on',
      });
    }
  });

  it('does not take a class that every box or the whole list has for a selection', async () => {
    const boxes = `<div class="list active"><div class="box active" ${clears}>One-time purchase</div><div class="box active">Best value</div></div><p>Free returns</p>`;
    expect(await trialOn(boxes)).toMatchObject({ plansAfter: [''], selected: false });
  });

  it('sees an option that reacts and keeps the plan', async () => {
    const trial = await trialOn(
      '<div onclick="this.className = \'on\'">One-time purchase</div><div>Subscribe</div>',
    );
    expect(trial).toMatchObject({ plansAfter: [PLAN], reacted: true });
  });

  it('picks a one-time option of a select', async () => {
    const trial = await trialOn(
      '<select onchange="document.forms[0].selling_plan.value = this.value"><option value="690030">Every month</option><option value="">One-time purchase</option></select>',
    );
    expect(trial).toMatchObject({ label: 'One-time purchase', plansAfter: [''] });
  });

  it.each([
    ['the form holds no plan', '<p>One-time purchase</p>', ''],
    ['the page names no one-time option', '<p>Best value</p>', PLAN],
    ['the words are a link', '<a href="#once">One-time purchase</a>', PLAN],
    ['the words are in the cart', '<div data-sl-drawer>One-time purchase</div>', PLAN],
  ])('tries nothing when %s', async (_case, options, plan) => {
    expect(await trialOn(options, plan)).toBeNull();
  });
});

describe('captureAll (other platforms)', () => {
  it('marks the cart as not filled: we only add products on Shopify', async () => {
    const result = await captureAll({
      auditId: 'audit_generic',
      browser,
      pages: {
        home: `${store.origin}/`,
        collection: null,
        product: `${store.origin}/products/everyday-blue-hoodie`,
        productHandle: null,
        cart: `${store.origin}/cart`,
        notes: [],
      },
      platform: GENERIC_PLATFORM,
      robots: { canFetch: () => true, loaded: true, homepageDisallowed: false },
      storage,
      throttle: new RequestThrottle(0),
      storeHostname: '127.0.0.1',
      log,
      deadline: Date.now() + 90_000,
    });
    const carts = result.captures.filter((c) => c.pageType === 'cart');
    expect(carts.map((c) => c.device).sort()).toEqual(['desktop', 'mobile']);
    for (const c of carts) expect(c.addedToCart).toBe(false);
    expect(result.captures.some((c) => c.pageType === 'cart_drawer')).toBe(false);
  }, 120_000);
});
