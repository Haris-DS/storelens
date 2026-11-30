import { describe, expect, it } from 'vitest';
import { buildAudienceProfile, type AudienceSignals } from '../src';

const base: AudienceSignals = {
  domain: 'shop.example',
  platform: 'shopify',
  currency: 'GBP',
  country: 'GB',
  locale: 'en-GB',
  texts: [],
  products: [],
  apps: [],
};

describe('buildAudienceProfile', () => {
  it('never outputs visitor percentages and always lists unknowns', () => {
    const p = buildAudienceProfile(base);
    expect(p.unknowns.length).toBeGreaterThanOrEqual(5);
    const all = JSON.stringify(p.hypotheses);
    expect(all).not.toMatch(/\d+% of (visitors|customers|sessions)/);
  });

  it('records observed facts separately from hypotheses', () => {
    const p = buildAudienceProfile({
      ...base,
      products: [{ title: 'Linen Shirt', price: 68, compareAtPrice: null, productType: 'Shirts' }],
      apps: ['Judge.me', 'Klarna'],
    });
    expect(p.observed.map((o) => o.label)).toEqual(
      expect.arrayContaining([
        'Currency',
        'Storefront country',
        'Language',
        'Audited product price',
        'Apps detected',
      ]),
    );
  });

  it('infers geography with evidence and capped confidence', () => {
    const geo = buildAudienceProfile(base).hypotheses.find((h) => h.key === 'geography');
    expect(geo?.statement).toMatch(/United Kingdom/);
    expect(geo?.confidence).toBe('medium');
    expect(geo?.evidence).toEqual(expect.arrayContaining(['Prices shown in GBP']));
    // Currency alone is weak evidence.
    const weak = buildAudienceProfile({ ...base, country: null, locale: null });
    expect(weak.hypotheses.find((h) => h.key === 'geography')?.confidence).toBe('low');
  });

  it('classifies price positioning and detects promotion-led stores', () => {
    const p = buildAudienceProfile({
      ...base,
      products: [{ title: 'Serum', price: 19, compareAtPrice: 38 }],
      texts: [
        'Black Friday sale — 50% off everything. Save now, use coupon SAVE20. Biggest deal of the year, clearance.',
      ],
      apps: ['Klarna'],
    });
    expect(p.hypotheses.find((h) => h.key === 'price_band')?.statement).toMatch(/impulse/i);
    const sens = p.hypotheses.find((h) => h.key === 'price_sensitivity');
    expect(sens?.evidence.join(' ')).toMatch(/50% off/);
    expect(sens?.evidence.join(' ')).toMatch(/Klarna/);
  });

  it('only claims a gender skew with enough lopsided evidence', () => {
    const none = buildAudienceProfile({ ...base, texts: ['Shop women and men'] });
    expect(none.hypotheses.find((h) => h.key === 'gender')).toBeUndefined();
    const female = buildAudienceProfile({
      ...base,
      texts: [
        "Women's dresses for her. Shop women, ladies lingerie, maternity, bridal and mum gifts. Women women women.",
      ],
    });
    const g = female.hypotheses.find((h) => h.key === 'gender');
    expect(g?.statement).toMatch(/women/);
    expect(['low', 'medium']).toContain(g?.confidence);
  });

  it('detects interests from product data and page copy, and a summary', () => {
    const p = buildAudienceProfile({
      ...base,
      products: [
        { title: 'Hydrating Serum', price: 42, compareAtPrice: null, productType: 'Skincare' },
      ],
      texts: ['Clean skincare: serum, cleanser and moisturiser with SPF. Skincare that works.'],
    });
    expect(p.hypotheses.find((h) => h.key === 'interests')?.statement).toMatch(/beauty & skincare/);
    expect(p.summary).toMatch(
      /^Likely core customer: .*beauty & skincare.*United Kingdom.*mid-market/,
    );
    expect(p.summary).toMatch(/hypothesis/);
  });

  it('matches non-English-adjacent text safely (Unicode word boundaries)', () => {
    const p = buildAudienceProfile({ ...base, texts: ['herbal tea, mention, menu, women'] });
    // "herbal"/"menu" must not count as "her"/"men".
    expect(p.hypotheses.find((h) => h.key === 'gender')).toBeUndefined();
  });

  it('returns no hypotheses (only unknowns) when there is no evidence', () => {
    const p = buildAudienceProfile({
      domain: 'x',
      platform: 'unknown',
      texts: [],
      products: [],
      apps: [],
    });
    expect(p.hypotheses).toEqual([]);
    expect(p.summary).toBeNull();
  });
});
