import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pino from 'pino';
import { startFixtureStore, type FixtureStore } from '@storelens/checks/testing';
import { BrowserHttpClient } from '../../src/browser/browser-http';
import { launchAuditBrowser, type AuditBrowser } from '../../src/browser/manager';
import { DnsGuard } from '../../src/net/ssrf';
import { detectPlatform, hasShopifyHints } from '../../src/pipeline/steps/detect-platform';
import { loadRobotsPolicy } from '../../src/services/robots';

const log = pino({ level: 'silent' });
const guard = new DnsGuard({ allowPrivate: true, lookup: async () => ['127.0.0.1'] });

let store: FixtureStore;
let browser: AuditBrowser;

beforeAll(async () => {
  store = await startFixtureStore();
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
});

describe('BrowserHttpClient', () => {
  it('fetches HTML by navigation and JSON/robots by same-origin in-page fetch', async () => {
    const context = await browser.newContext('desktop');
    const http = new BrowserHttpClient(context, log);
    try {
      const home = await http.fetch(`${store.origin}/`);
      expect(home.status).toBe(200);
      expect(home.headers['x-shopid']).toBe('12345');
      expect(home.body).toContain('shopify-section-header');
      expect(home.finalUrl).toBe(`${store.origin}/`);
      expect(hasShopifyHints(home)).toBe(true);

      const products = await http.fetch(`${store.origin}/products.json?limit=1`);
      expect(products.status).toBe(200);
      expect(products.contentType).toContain('application/json');
      expect(JSON.parse(products.body).products[0].handle).toBe('everyday-blue-hoodie');

      const cart = await http.fetch(`${store.origin}/cart.js`);
      expect(JSON.parse(cart.body).token).toBe('fixture-token');

      const info = detectPlatform({ html: home, productsJson: products, cartJs: cart });
      expect(info.platform).toBe('shopify');
      expect(info.signals).toEqual(
        expect.arrayContaining([
          'Shopify response headers',
          '/products.json returned products',
          '/cart.js returned a cart',
        ]),
      );

      const robots = await loadRobotsPolicy(store.origin, http, 'StoreLensBot');
      expect(robots.loaded).toBe(true);
      expect(robots.canFetch(`${store.origin}/collections/all?sort_by=best-selling`)).toBe(false);

      // The browser identifies itself on navigations and in-page fetches alike.
      expect(store.requests.every((r) => r.userAgent?.includes('StoreLensBot/1.0'))).toBe(true);
    } finally {
      await http.close();
      await context.close();
    }
  });

  it('refuses non-http schemes and surfaces blocked hosts as errors', async () => {
    const strictGuard = new DnsGuard({ lookup: async () => ['10.0.0.1'] });
    const strictBrowser = await launchAuditBrowser({
      guard: strictGuard,
      botToken: 'StoreLensBot/1.0',
      pinnedHosts: [],
      log,
    });
    const context = await strictBrowser.newContext('desktop');
    const http = new BrowserHttpClient(context, log);
    try {
      await expect(http.fetch('ftp://store.example/')).rejects.toMatchObject({
        code: 'BAD_SCHEME',
      });
      await expect(http.fetch(`http://private.example:${store.port}/`)).rejects.toMatchObject({
        code: expect.stringMatching(/BLOCKED|NETWORK/),
      });
    } finally {
      await http.close();
      await context.close();
      await strictBrowser.close();
    }
  });
});
