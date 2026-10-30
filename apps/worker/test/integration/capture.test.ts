import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pino from 'pino';
import { startFixtureStore, type FixtureStore } from '@storelens/checks/testing';
import { launchAuditBrowser, type AuditBrowser } from '../../src/browser/manager.js';
import { capturePage } from '../../src/browser/capture.js';
import { RequestThrottle, SafeHttpClient } from '../../src/net/http.js';
import { DnsGuard } from '../../src/net/ssrf.js';
import { captureAll } from '../../src/pipeline/steps/capture-all.js';
import { detectPlatform, hasShopifyHints } from '../../src/pipeline/steps/detect-platform.js';
import { discoverPages } from '../../src/pipeline/steps/discover-pages.js';
import { loadRobotsPolicy } from '../../src/services/robots.js';
import { LocalStorage } from '../../src/services/storage.js';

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

      const cart = result.captures.find((c) => c.pageType === 'cart' && c.device === 'mobile');
      expect(cart?.cart?.itemCount).toBeGreaterThanOrEqual(1);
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
