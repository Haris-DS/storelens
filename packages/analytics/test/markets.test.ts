import { describe, expect, it } from 'vitest';
import {
  MARKET_CODES,
  MARKET_PLAYBOOKS,
  buildAudienceProfile,
  buildMarketInsights,
  inferMarket,
  regionOf,
} from '../src';

describe('inferMarket', () => {
  it('prefers the storefront country, then locale region, then currency', () => {
    expect(inferMarket({ country: 'NL', currency: 'EUR', locale: 'en' })?.code).toBe('NL');
    expect(inferMarket({ country: null, currency: 'EUR', locale: 'de-DE' })?.code).toBe('DE');
    expect(inferMarket({ country: null, currency: 'PKR', locale: 'en' })?.code).toBe('PK');
    expect(inferMarket({ country: 'DK', currency: null, locale: null })?.code).toBe('SE'); // Nordics
  });

  it('does not guess a country from the euro alone', () => {
    expect(inferMarket({ country: null, currency: 'EUR', locale: 'en' })).toBeNull();
  });
});

describe('buildMarketInsights', () => {
  it('checks the market’s preferred payment methods against what the store shows', () => {
    const m = buildMarketInsights({
      country: 'NL',
      haystack: '<svg aria-labelledby="pi-paypal"></svg><svg aria-labelledby="pi-klarna"></svg>',
    });
    expect(m.market?.name).toBe('Netherlands');
    expect(m.basis).toMatch(/NL/);
    const byKey = Object.fromEntries(m.payments.map((p) => [p.key, p.seen]));
    expect(byKey.ideal).toBe(false); // the biggest gap for a Dutch store
    expect(byKey.paypal).toBe(true);
    expect(m.detectedPayments).toEqual(expect.arrayContaining(['PayPal', 'Klarna']));
  });

  it('does not mistake ordinary English words for payment brands', () => {
    const m = buildMarketInsights({
      country: 'NL',
      haystack:
        'The ideal shirt for summer. We affirm our commitment. Pay now and swish into style. Use code SAVE10.',
    });
    expect(m.detectedPayments).toEqual([]);
  });

  it('detects cross-border selling and adds localization tactics', () => {
    const m = buildMarketInsights({
      country: 'GB',
      haystack: 'We ship worldwide. Country/region: United Kingdom (GBP £)',
    });
    expect(m.crossBorder.likely).toBe(true);
    expect(m.crossBorder.evidence).toHaveLength(2);
    expect(m.crossBorder.tactics.map((t) => t.title)).toContain('Show duties and taxes up front');
    expect(buildMarketInsights({ country: 'GB', haystack: '' }).crossBorder.likely).toBe(false);
  });

  it('every playbook has payments and tactics', () => {
    for (const p of Object.values(MARKET_PLAYBOOKS)) {
      expect(p.payments.length, p.code).toBeGreaterThan(0);
      expect(p.tactics.length, p.code).toBeGreaterThan(0);
    }
  });
});

describe('audience actions', () => {
  it('attaches concrete actions to each hypothesis', () => {
    const p = buildAudienceProfile({
      domain: 'x',
      platform: 'shopify',
      currency: 'GBP',
      country: 'GB',
      locale: 'en-GB',
      texts: [
        'Skincare serum cleanser moisturiser SPF skincare. Gift wrap for her, gift guide, christmas gifts.',
      ],
      products: [
        { title: 'Hydrating Serum', price: 240, compareAtPrice: null, productType: 'Skincare' },
      ],
      apps: [],
    });
    const by = Object.fromEntries(p.hypotheses.map((h) => [h.key, h.actions ?? []]));
    expect(by.price_band?.join(' ')).toMatch(/rich media/); // premium band
    expect(by.interests?.join(' ')).toMatch(/ingredients/);
    expect(by.gifting?.join(' ')).toMatch(/gift wrap/i);
    expect(p.hypotheses.every((h) => (h.actions ?? []).length > 0)).toBe(true);
  });
});

describe('target market chosen by the merchant', () => {
  it('overrides storefront inference', () => {
    const r = buildMarketInsights({
      targetMarket: 'ae',
      country: 'US',
      currency: 'USD',
      haystack: 'pi-apple_pay',
    });
    expect(r.market?.code).toBe('AE');
    expect(r.basis).toMatch(/You chose United Arab Emirates/);
  });
  it('ignores unknown codes and falls back to inference', () => {
    const r = buildMarketInsights({ targetMarket: 'ZZ', country: 'GB', haystack: '' });
    expect(r.market?.code).toBe('GB');
  });
  it('groups every picker market under a region', () => {
    expect(MARKET_CODES).toContain('PK');
    expect(regionOf('DE')).toBe('Europe');
    expect(regionOf('SA')).toBe('Middle East');
  });
});
