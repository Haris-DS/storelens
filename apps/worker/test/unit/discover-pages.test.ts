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
