import { describe, expect, it } from 'vitest';
import { describeTheme, detectShopifyStorefront, parseShopifyTheme } from '../src/shopify-theme';

const page = (theme: string) =>
  `<html><head><script>var Shopify = Shopify || {};Shopify.shop = "acme.myshopify.com";Shopify.theme = ${theme};Shopify.theme.handle = "null";</script></head></html>`;

describe('parseShopifyTheme', () => {
  it('reads schema name, version and Theme Store id from a renamed theme', () => {
    const t = parseShopifyTheme(
      page(
        '{"name":"Copy of Dawn – live","id":134567,"schema_name":"Dawn","schema_version":"15.0.0","theme_store_id":887,"role":"main"}',
      ),
    );
    expect(t).toMatchObject({
      theme: 'Dawn',
      label: 'Copy of Dawn – live',
      version: '15.0.0',
      themeStoreId: 887,
      themeId: 134567,
      role: 'main',
      renamed: true,
      custom: false,
    });
    expect(t && describeTheme(t)).toBe('Dawn 15.0.0');
  });

  it('falls back to the label for older themes and flags custom builds', () => {
    const t = parseShopifyTheme(
      page('{"name":"Acme Custom","id":1,"theme_store_id":null,"role":"main"}'),
    );
    expect(t).toMatchObject({
      theme: 'Acme Custom',
      themeStoreId: null,
      custom: true,
      renamed: false,
    });
  });

  it('tolerates invalid JSON', () => {
    const t = parseShopifyTheme(
      page('{"name":"Impulse","schema_name":"Impulse",theme_store_id:857}'),
    );
    expect(t?.theme).toBe('Impulse');
  });

  it('returns null when no theme object is present', () => {
    expect(parseShopifyTheme('<html></html>')).toBeNull();
  });
});

describe('detectShopifyStorefront', () => {
  it('detects Shopify from the shop global or CDN markers', () => {
    expect(detectShopifyStorefront(page('{"name":"Dawn","schema_name":"Dawn"}'))).toMatchObject({
      isShopify: true,
      shop: 'acme.myshopify.com',
    });
    expect(
      detectShopifyStorefront('<img src="https://cdn.shopify.com/s/files/1/x.png">').isShopify,
    ).toBe(true);
    expect(detectShopifyStorefront('<html><body>WordPress</body></html>').isShopify).toBe(false);
  });
});
