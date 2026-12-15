import { describe, expect, it } from 'vitest';
import type { PlatformInfo } from '@storelens/shared';
import type { SafeFetchResult, SafeHttpClient } from '../../src/net/http';
import { type AuditError } from '../../src/pipeline/errors';
import {
  discoverPages,
  extractLinks,
  isMerchProductUrl,
  pickProductLink,
} from '../../src/pipeline/steps/discover-pages';
import type { RobotsPolicy } from '../../src/services/robots';

const ORIGIN = 'https://store.example';

const shopify: PlatformInfo = {
  platform: 'shopify',
  confidence: 1,
  signals: [],
  detectedApps: [],
  passwordProtected: false,
  botProtected: false,
};
const woo: PlatformInfo = { ...shopify, platform: 'woocommerce' };

function fakeHttp(
  routes: Record<string, { status?: number; body: string }>,
): SafeHttpClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async fetch(url: string): Promise<SafeFetchResult> {
      calls.push(url);
      const path = url.replace(ORIGIN, '');
      const r = routes[path];
      if (!r)
        return {
          url,
          finalUrl: url,
          status: 404,
          headers: {},
          body: '',
          truncated: false,
          redirects: [],
          contentType: 'text/html',
          durationMs: 1,
        };
      return {
        url,
        finalUrl: url,
        status: r.status ?? 200,
        headers: {},
        body: r.body,
        truncated: false,
        redirects: [],
        contentType: 'text/html',
        durationMs: 1,
      };
    },
    async close() {},
  } as unknown as SafeHttpClient & { calls: string[] };
}

const allowAll: RobotsPolicy = { canFetch: () => true, loaded: true, homepageDisallowed: false };
/** Shopify's default robots.txt disallows sort_by and /collections.json but allows /products.json. */
const shopifyDefaultRobots: RobotsPolicy = {
  canFetch: (url) => !/sort_by|collections\.json|\/checkout/.test(url),
  loaded: true,
  homepageDisallowed: false,
};

const noThrottle = async () => undefined;

describe('extractLinks', () => {
  it('returns same-origin absolute links in order, deduplicated', () => {
    const html = `<a href="/collections/hoodies">A</a><a href="https://store.example/products/x?v=1">B</a><a href="https://other.com/">C</a><a href="/collections/hoodies">D</a><a href="#top">E</a>`;
    expect(extractLinks(html, ORIGIN)).toEqual([
      `${ORIGIN}/collections/hoodies`,
      `${ORIGIN}/products/x?v=1`,
    ]);
  });
});

describe('discoverPages (Shopify)', () => {
  it('uses nav collection and best-selling sort when robots allow it', async () => {
    const http = fakeHttp({
      '/collections/all?sort_by=best-selling': {
        body: '<a href="/products/best-hoodie">x</a><a href="/products/second">y</a>',
      },
    });
    const pages = await discoverPages({
      origin: ORIGIN,
      homepageHtml:
        '<nav><a href="/collections/hoodies">Hoodies</a></nav><a href="/products/some-product">p</a>',
      platform: shopify,
      robots: allowAll,
      http,
      throttle: noThrottle,
    });
    expect(pages.collection).toBe(`${ORIGIN}/collections/hoodies`);
    expect(pages.product).toBe(`${ORIGIN}/products/best-hoodie`);
    expect(pages.productHandle).toBe('best-hoodie');
    expect(pages.cart).toBe(`${ORIGIN}/cart`);
    expect(pages.notes).toContain('Product chosen from best-selling sort.');
  });

  it('falls back to /products.json (first available product with images) under default robots', async () => {
    const http = fakeHttp({
      '/products.json?limit=12': {
        body: JSON.stringify({
          products: [
            { handle: 'sold-out', images: [{}], variants: [{ available: false }] },
            { handle: 'no-images', images: [], variants: [{ available: true }] },
            { handle: 'good-one', images: [{}], variants: [{ available: true }] },
          ],
        }),
      },
    });
    const pages = await discoverPages({
      origin: ORIGIN,
      homepageHtml: '<a href="/collections/sale">Sale</a>',
      platform: shopify,
      robots: shopifyDefaultRobots,
      http,
      throttle: noThrottle,
    });
    expect(http.calls.some((c) => c.includes('sort_by'))).toBe(false);
    expect(pages.product).toBe(`${ORIGIN}/products/good-one`);
    expect(pages.productHandle).toBe('good-one');
  });

  it('falls back to homepage product links, then the collection page', async () => {
    const http = fakeHttp({
      '/collections/all': { body: '<a href="/collections/all/products/from-collection">p</a>' },
    });
    const pages = await discoverPages({
      origin: ORIGIN,
      homepageHtml: '<p>no products</p>',
      platform: shopify,
      robots: shopifyDefaultRobots,
      http,
      throttle: noThrottle,
    });
    expect(pages.collection).toBe(`${ORIGIN}/collections/all`);
    expect(pages.product).toBe(`${ORIGIN}/products/from-collection`);
    expect(pages.notes).toContain('Product chosen from the collection page.');
  });

  it('throws NO_PRODUCT_FOUND when nothing works', async () => {
    const http = fakeHttp({});
    await expect(
      discoverPages({
        origin: ORIGIN,
        homepageHtml: '<p>empty</p>',
        platform: shopify,
        robots: shopifyDefaultRobots,
        http,
        throttle: noThrottle,
      }),
    ).rejects.toMatchObject({ code: 'NO_PRODUCT_FOUND' } satisfies Partial<AuditError>);
  });

  it('calls the throttle before each extra request', async () => {
    let waits = 0;
    const http = fakeHttp({
      '/products.json?limit=12': {
        body: '{"products":[{"handle":"h","images":[{}],"variants":[{"available":true}]}]}',
      },
    });
    await discoverPages({
      origin: ORIGIN,
      homepageHtml: '',
      platform: shopify,
      robots: shopifyDefaultRobots,
      http,
      throttle: async () => {
        waits += 1;
      },
    });
    expect(waits).toBe(http.calls.length);
  });
});

describe('discoverPages (non-Shopify)', () => {
  it('picks generic category/product/cart links without extra requests', async () => {
    const http = fakeHttp({});
    const pages = await discoverPages({
      origin: ORIGIN,
      homepageHtml:
        '<a href="/category/shoes">Shoes</a><a href="/product/runner-x">Runner</a><a href="/cart">Cart</a>',
      platform: woo,
      robots: allowAll,
      http,
      throttle: noThrottle,
    });
    expect(pages).toMatchObject({
      collection: `${ORIGIN}/category/shoes`,
      product: `${ORIGIN}/product/runner-x`,
      cart: `${ORIGIN}/cart`,
      productHandle: null,
    });
    expect(http.calls).toEqual([]);
  });
});

describe('pickProductLink', () => {
  const o = 'https://shop.example';
  it('skips gift cards and other non-merchandise in header menus', () => {
    expect(
      pickProductLink([
        `${o}/products/gift-card`,
        `${o}/products/shipping-protection`,
        `${o}/products/dark-roast`,
      ]),
    ).toBe(`${o}/products/dark-roast`);
  });
  it('prefers products linked more than once (grid image + title)', () => {
    expect(
      pickProductLink([
        `${o}/products/menu-feature`,
        `${o}/products/bestseller`,
        `${o}/collections/all/products/bestseller`,
      ]),
    ).toBe(`${o}/products/bestseller`);
  });
  it('returns undefined when only non-merchandise is linked', () => {
    expect(pickProductLink([`${o}/products/e-gift-card`])).toBeUndefined();
    expect(isMerchProductUrl(`${o}/products/linen-shirt`)).toBe(true);
  });
});

describe('discoverPages with a pasted page link', () => {
  const base = {
    origin: ORIGIN,
    homepageHtml: '<a href="/collections/hoodies">x</a><a href="/products/auto-pick">y</a>',
    platform: shopify,
    robots: allowAll,
    throttle: noThrottle,
  };
  it('audits the product the merchant pasted, even via a collection path', async () => {
    const http = fakeHttp({});
    const pages = await discoverPages({
      ...base,
      http,
      entryUrl: 'https://store.example/collections/sale/products/linen-shirt/',
    });
    expect(pages.product).toBe(`${ORIGIN}/products/linen-shirt`);
    expect(pages.productHandle).toBe('linen-shirt');
    expect(http.calls.some((c) => c.includes('sort_by'))).toBe(false);
  });
  it('audits the collection the merchant pasted', async () => {
    const pages = await discoverPages({
      ...base,
      http: fakeHttp({}),
      entryUrl: 'https://store.example/collections/summer',
    });
    expect(pages.collection).toBe(`${ORIGIN}/collections/summer`);
  });
  it('audits any other pasted page first as a landing page, plus the store', async () => {
    const pages = await discoverPages({
      ...base,
      http: fakeHttp({}),
      entryUrl: 'https://store.example/pages/hidden-benefits/',
    });
    expect(pages.landing).toBe(`${ORIGIN}/pages/hidden-benefits`);
    expect(pages.collection).toBe(`${ORIGIN}/collections/hoodies`);
    expect(pages.notes.join(' ')).toMatch(/page you entered first/);
  });
});

describe('collection discovery', () => {
  it('skips Shopify’s hidden frontpage collection', async () => {
    const pages = await discoverPages({
      origin: ORIGIN,
      homepageHtml:
        '<a href="/collections/frontpage">x</a><a href="/collections/tees">y</a><a href="/products/tee">z</a>',
      platform: shopify,
      robots: allowAll,
      http: fakeHttp({}),
      throttle: noThrottle,
    });
    expect(pages.collection).toBe(`${ORIGIN}/collections/tees`);
  });
});

describe('free gifts and downloads are not audited as the product', () => {
  const input = {
    origin: ORIGIN,
    homepageHtml: '<a href="/collections/sale">Sale</a>',
    platform: shopify,
    throttle: noThrottle,
  };
  const listed = (handle: string, ...prices: (string | number)[]) => ({
    handle,
    images: [{}],
    variants: prices.map((price) => ({ available: true, price })),
  });
  const productsJson = (...products: object[]) => ({
    '/products.json?limit=12': { body: JSON.stringify({ products }) },
  });

  it('takes the first product that costs something from /products.json', async () => {
    const pages = await discoverPages({
      ...input,
      robots: shopifyDefaultRobots,
      http: fakeHttp(
        productsJson(
          listed('recipe-download', '0.00'),
          listed('bonus-tote', 0),
          listed('sleep-tea', '0.00', '18.00'),
          listed('night-balm', '24.00'),
        ),
      ),
    });
    // A free sample size does not make the product free.
    expect(pages.product).toBe(`${ORIGIN}/products/sleep-tea`);
    expect(pages.notes.join(' ')).toContain('first available product with images');
  });

  it('keeps the first product when every product is free or has no readable price', async () => {
    const free = await discoverPages({
      ...input,
      robots: shopifyDefaultRobots,
      http: fakeHttp(productsJson(listed('guide-one', '0.00'), listed('guide-two', '0.00'))),
    });
    expect(free.product).toBe(`${ORIGIN}/products/guide-one`);
    const unknown = await discoverPages({
      ...input,
      robots: shopifyDefaultRobots,
      http: fakeHttp(productsJson(listed('sleep-tea', 'n/a'), listed('night-balm', '24.00'))),
    });
    expect(unknown.product).toBe(`${ORIGIN}/products/sleep-tea`);
  });

  it('checks the price of a best seller, because a gift is in every order', async () => {
    const http = fakeHttp({
      '/collections/all?sort_by=best-selling': {
        body: '<a href="/products/recipe-download">a</a><a href="/products/sleep-tea">b</a>',
      },
      '/products/recipe-download.js': { body: '{"price":0,"price_max":0}' },
      '/products/sleep-tea.js': { body: '{"price":1800,"price_max":1800}' },
    });
    const pages = await discoverPages({ ...input, robots: allowAll, http });
    expect(pages.product).toBe(`${ORIGIN}/products/sleep-tea`);
    expect(pages.notes).toContain('Product chosen from best-selling sort.');
  });

  it('checks homepage links too, and falls back to a free product when there is no other', async () => {
    const home = (links: string) => ({
      ...input,
      homepageHtml: links,
      robots: shopifyDefaultRobots,
    });
    const routes = {
      '/products/recipe-download.js': { body: '{"price":0,"price_max":0}' },
      '/products/sleep-tea.js': { body: '{"price":1800,"price_max":1800}' },
    };
    const gift = '<a href="/products/recipe-download">a</a>';
    const both = await discoverPages({
      ...home(`${gift}<a href="/products/sleep-tea">b</a>`),
      http: fakeHttp(routes),
    });
    expect(both.product).toBe(`${ORIGIN}/products/sleep-tea`);
    const only = await discoverPages({ ...home(gift), http: fakeHttp(routes) });
    expect(only.product).toBe(`${ORIGIN}/products/recipe-download`);
  });

  it('stops after a few price checks', async () => {
    const http = fakeHttp({
      '/collections/all?sort_by=best-selling': {
        body: Array.from({ length: 12 }, (_, i) => `<a href="/products/gift-${i}">g</a>`).join(''),
      },
      ...Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [`/products/gift-${i}.js`, { body: '{"price":0}' }]),
      ),
      ...productsJson(listed('night-balm', '24.00')),
    });
    const pages = await discoverPages({ ...input, robots: allowAll, http });
    expect(http.calls.filter((c) => c.endsWith('.js')).length).toBeLessThanOrEqual(3);
    expect(pages.product).toBe(`${ORIGIN}/products/night-balm`);
  });

  it('audits a free product when the merchant pasted it', async () => {
    const pages = await discoverPages({
      ...input,
      robots: allowAll,
      http: fakeHttp({ '/products/recipe-download.js': { body: '{"price":0}' } }),
      entryUrl: 'https://store.example/products/recipe-download',
    });
    expect(pages.product).toBe(`${ORIGIN}/products/recipe-download`);
  });
});

describe('choosing a collection when the homepage links none', () => {
  const pick = async (collections: { handle: string; products_count?: number }[]) =>
    (
      await discoverPages({
        origin: ORIGIN,
        homepageHtml: '<a href="/products/sleep-tea">z</a>',
        platform: shopify,
        robots: allowAll,
        http: fakeHttp({ '/collections.json?limit=10': { body: JSON.stringify({ collections }) } }),
        throttle: noThrottle,
      })
    ).collection;

  it('prefers one with enough products to browse', async () => {
    const tiny = { handle: 'single-product', products_count: 1 };
    expect(
      await pick([
        tiny,
        { handle: 'teas', products_count: 6 },
        { handle: 'all-balms', products_count: 30 },
      ]),
    ).toBe(`${ORIGIN}/collections/teas`);
    expect(await pick([tiny, { handle: 'pair', products_count: 2 }])).toBe(
      `${ORIGIN}/collections/pair`,
    );
    expect(await pick([{ handle: 'no-count' }, { handle: 'teas', products_count: 6 }])).toBe(
      `${ORIGIN}/collections/no-count`,
    );
  });
});
