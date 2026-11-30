import { describe, expect, it } from 'vitest';
import { ALL_CHECKS, getCheck } from '@storelens/checks';
import {
  WOO_OVERRIDES,
  adapterFor,
  genericAdapter,
  shopifyAdapter,
  wooCommerceAdapter,
} from '../src';

const sticky = getCheck('pdp.sticky_atc');
if (!sticky) throw new Error('pdp.sticky_atc missing from registry');

describe('adapterFor', () => {
  it('maps platforms to adapters', () => {
    expect(adapterFor('shopify').id).toBe('shopify');
    expect(adapterFor('unknown').id).toBe('shopify'); // unchanged public-audit behaviour
    expect(adapterFor(null).id).toBe('shopify');
    expect(adapterFor('woocommerce').id).toBe('woocommerce');
    expect(adapterFor('wix').id).toBe('generic');
  });
});

describe('shopify adapter', () => {
  it('passes the existing guide through unchanged', () => {
    const g = shopifyAdapter.adaptFixGuide(sticky.id, sticky.fixGuide);
    expect(g).toEqual({ ...sticky.fixGuide, platform: 'shopify', platformSpecific: true });
  });

  it('links into the admin only for a valid myshopify domain', () => {
    expect(
      shopifyAdapter.editorLink('theme', {
        url: 'https://x.com',
        shopifyShopDomain: 'acme.myshopify.com',
      }),
    ).toBe('https://acme.myshopify.com/admin/themes/current/editor');
    expect(shopifyAdapter.editorLink('theme', { url: 'https://x.com' })).toBeNull();
    expect(
      shopifyAdapter.editorLink('theme', { url: 'https://x.com', shopifyShopDomain: 'evil.com/x' }),
    ).toBeNull();
  });
});

describe('woocommerce adapter', () => {
  it('every override targets a real check', () => {
    for (const id of Object.keys(WOO_OVERRIDES)) expect(getCheck(id), id).toBeDefined();
  });

  it('uses Woo steps where written', () => {
    const g = wooCommerceAdapter.adaptFixGuide(sticky.id, sticky.fixGuide);
    expect(g.platformSpecific).toBe(true);
    expect(g.steps.join(' ')).toMatch(/Elementor|Appearance → Customize/);
  });

  it('never leaks Shopify menu paths, for any check', () => {
    for (const check of ALL_CHECKS) {
      const g = wooCommerceAdapter.adaptFixGuide(check.id, check.fixGuide);
      const text = [g.what, g.why, ...g.steps, g.freeOption, g.appOption, g.measure].join('\n');
      expect(text, check.id).not.toMatch(/Online Store →|Shopify App Store|Shopify Analytics/);
    }
  });

  it('falls back to neutral steps without an override', () => {
    const check = ALL_CHECKS.find((c) => !WOO_OVERRIDES[c.id]);
    if (!check) return;
    const g = wooCommerceAdapter.adaptFixGuide(check.id, check.fixGuide);
    expect(g.platformSpecific).toBe(false);
    expect(g.steps[0]).toMatch(/WordPress admin/);
  });

  it('links into wp-admin on the store origin', () => {
    expect(
      wooCommerceAdapter.editorLink('shipping', { url: 'https://shop.example.com/path' }),
    ).toBe('https://shop.example.com/wp-admin/admin.php?page=wc-settings&tab=shipping');
    expect(wooCommerceAdapter.editorLink('theme', { url: 'not a url' })).toBeNull();
  });
});

describe('generic adapter', () => {
  it('is neutral and has no deep links', () => {
    const g = genericAdapter.adaptFixGuide(sticky.id, sticky.fixGuide);
    expect(g.platformSpecific).toBe(false);
    expect(g.steps.join(' ')).not.toMatch(/Shopify/);
    expect(genericAdapter.editorLink('theme', { url: 'https://x.com' })).toBeNull();
  });
});
