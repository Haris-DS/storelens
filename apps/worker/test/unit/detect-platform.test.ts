import { describe, expect, it } from 'vitest';
import type { SafeFetchResult } from '../../src/net/http';
import { AuditError } from '../../src/pipeline/errors';
import {
  classifyOtherPlatform,
  detectPlatform,
  extractScriptSrcs,
  hasShopifyHints,
  looksBotProtected,
  looksPasswordProtected,
  parseShopifyGlobals,
} from '../../src/pipeline/steps/detect-platform';

function res(overrides: Partial<SafeFetchResult> & { body: string }): SafeFetchResult {
  return {
    url: 'https://store.example/',
    finalUrl: 'https://store.example/',
    status: 200,
    headers: {},
    truncated: false,
    redirects: [],
    contentType: 'text/html; charset=utf-8',
    durationMs: 100,
    ...overrides,
  };
}

const SHOPIFY_HOME = `<!doctype html><html><head>
<script>window.Shopify = window.Shopify || {};
Shopify.shop = "fixture-store.myshopify.com";
Shopify.locale = "en";
Shopify.currency = {"active":"USD","rate":"1.0"};
Shopify.country = "US";
Shopify.theme = {"name":"Dawn","id":123456789,"schema_name":"Dawn","schema_version":"15.2.0","theme_store_id":887,"role":"main"};
</script>
<link rel="stylesheet" href="https://store.example/cdn/shop/t/5/assets/base.css">
<script src="https://cdn.shopify.com/s/files/1/0001/theme.js"></script>
<script src="https://cdn.judge.me/widget_v3/judgeme.js"></script>
<script src="/cdn/shop/t/5/assets/global.js"></script>
</head><body><div id="shopify-section-header" class="shopify-section"></div></body></html>`;

function codeOf(fn: () => unknown): string {
  try {
    fn();
    return 'ok';
  } catch (e) {
    return e instanceof AuditError ? e.code : 'other';
  }
}

describe('parseShopifyGlobals', () => {
  it('extracts shop, currency, country, locale and theme', () => {
    expect(parseShopifyGlobals(SHOPIFY_HOME)).toEqual({
      shop: 'fixture-store.myshopify.com',
      currency: 'USD',
      country: 'US',
      locale: 'en',
      theme: {
        id: 123456789,
        name: 'Dawn',
        schemaName: 'Dawn',
        schemaVersion: '15.2.0',
        role: 'main',
      },
    });
  });
  it('tolerates missing globals', () => {
    expect(parseShopifyGlobals('<html></html>')).toEqual({});
  });
});

describe('extractScriptSrcs', () => {
  it('resolves relative URLs and dedupes', () => {
    const srcs = extractScriptSrcs(SHOPIFY_HOME, 'https://store.example/');
    expect(srcs).toContain('https://store.example/cdn/shop/t/5/assets/global.js');
    expect(srcs).toContain('https://cdn.judge.me/widget_v3/judgeme.js');
    expect(new Set(srcs).size).toBe(srcs.length);
  });
});

describe('looksBotProtected / looksPasswordProtected', () => {
  it('treats a bare 429/403 without storefront markup as bot protection (Shopify edge)', () => {
    expect(
      looksBotProtected(res({ body: '<html><body>Too many requests</body></html>', status: 429 })),
    ).toBe(true);
    expect(looksBotProtected(res({ body: '', status: 403 }))).toBe(true);
    // A real storefront that happens to 403 a page still carries Shopify markup → not a challenge.
    expect(looksBotProtected(res({ body: SHOPIFY_HOME, status: 403 }))).toBe(false);
    expect(
      codeOf(() => detectPlatform({ html: res({ body: 'Too many requests', status: 429 }) })),
    ).toBe('BOT_PROTECTED');
  });
  it('detects Cloudflare challenges by header, status+body, or title', () => {
    expect(
      looksBotProtected(res({ body: '', status: 403, headers: { 'cf-mitigated': 'challenge' } })),
    ).toBe(true);
    expect(
      looksBotProtected(
        res({
          body: '<html><title>Just a moment...</title><div id="cf-browser-verification"></div>',
          status: 503,
        }),
      ),
    ).toBe(true);
    expect(
      looksBotProtected(
        res({ body: '<html><head><title>Just a moment...</title></head></html>', status: 200 }),
      ),
    ).toBe(true);
    expect(looksBotProtected(res({ body: SHOPIFY_HOME }))).toBe(false);
  });
  it('detects the Shopify password page by path or markup', () => {
    expect(
      looksPasswordProtected(
        res({ body: '<html></html>', finalUrl: 'https://store.example/password' }),
      ),
    ).toBe(true);
    expect(
      looksPasswordProtected(
        res({
          body: '<html><body class="template-password"><form action="/password">shopify</form></body></html>',
        }),
      ),
    ).toBe(true);
    expect(looksPasswordProtected(res({ body: SHOPIFY_HOME }))).toBe(false);
  });
});

describe('classifyOtherPlatform', () => {
  it('recognizes common platforms', () => {
    expect(
      classifyOtherPlatform('<link href="/wp-content/plugins/woocommerce/x.css">').platform,
    ).toBe('woocommerce');
    expect(
      classifyOtherPlatform('<script src="https://cdn11.bigcommerce.com/x.js">').platform,
    ).toBe('bigcommerce');
    expect(
      classifyOtherPlatform('<script src="https://static1.squarespace.com/x.js">').platform,
    ).toBe('squarespace');
    expect(
      classifyOtherPlatform('<script src="https://static.parastorage.com/x.js">').platform,
    ).toBe('wix');
    expect(
      classifyOtherPlatform('<script src="/static/version1700/frontend/Magento/luma/x.js">')
        .platform,
    ).toBe('magento');
    expect(classifyOtherPlatform('<script src="https://cdn.salla.network/x.js">').platform).toBe(
      'salla',
    );
    expect(classifyOtherPlatform('<form action="/cart/add"></form>').platform).toBe('other');
    expect(classifyOtherPlatform('<html>hello</html>').platform).toBe('unknown');
  });
});

describe('detectPlatform', () => {
  it('identifies Shopify with theme, shop domain and installed apps', () => {
    const info = detectPlatform({
      html: res({ body: SHOPIFY_HOME, headers: { 'x-shopid': '123' } }),
      productsJson: res({ body: '{"products":[{"id":1}]}', contentType: 'application/json' }),
      cartJs: res({ body: '{"token":"abc","items":[]}', contentType: 'application/json' }),
    });
    expect(info.platform).toBe('shopify');
    expect(info.confidence).toBeGreaterThan(0.8);
    expect(info.shopify?.shopDomain).toBe('fixture-store.myshopify.com');
    expect(info.shopify?.themeName).toBe('Dawn');
    expect(info.shopify?.themeSchemaVersion).toBe('15.2.0');
    expect(info.detectedApps.map((a) => a.name)).toEqual(['Judge.me']);
    expect(info.signals).toEqual(
      expect.arrayContaining([
        'Shopify response headers',
        '/products.json returned products',
        '/cart.js returned a cart',
      ]),
    );
  });
  it('identifies Shopify from HTML alone when the JSON probes are missing', () => {
    const info = detectPlatform({ html: res({ body: SHOPIFY_HOME }) });
    expect(info.platform).toBe('shopify');
  });
  it('classifies non-Shopify stores as limited audits', () => {
    const info = detectPlatform({
      html: res({ body: '<html><link href="/wp-content/plugins/woocommerce/x.css"></html>' }),
    });
    expect(info.platform).toBe('woocommerce');
    expect(info.signals).toContain('WooCommerce markup');
  });
  it('fails clearly on bot protection, password pages, errors and non-HTML', () => {
    expect(
      codeOf(() =>
        detectPlatform({
          html: res({ body: '', status: 403, headers: { 'cf-mitigated': 'challenge' } }),
        }),
      ),
    ).toBe('BOT_PROTECTED');
    expect(
      codeOf(() =>
        detectPlatform({
          html: res({ body: SHOPIFY_HOME, finalUrl: 'https://store.example/password' }),
        }),
      ),
    ).toBe('PASSWORD_PROTECTED');
    expect(codeOf(() => detectPlatform({ html: res({ body: 'nope', status: 500 }) }))).toBe(
      'UNREACHABLE',
    );
    expect(
      codeOf(() => detectPlatform({ html: res({ body: '{}', contentType: 'application/json' }) })),
    ).toBe('NOT_HTML');
  });
  it('hasShopifyHints gates the JSON probes', () => {
    expect(hasShopifyHints(res({ body: SHOPIFY_HOME }))).toBe(true);
    expect(hasShopifyHints(res({ body: '<html>plain</html>' }))).toBe(false);
    expect(hasShopifyHints(res({ body: '<html>plain</html>', headers: { 'x-shopid': '1' } }))).toBe(
      true,
    );
  });
});
