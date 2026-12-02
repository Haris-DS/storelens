import { describe, expect, it } from 'vitest';
import {
  buildMultiMarketInsights,
  hreflangTags,
  MAX_MARKETS,
  selectorCountries,
} from '../src/multi-market';

const HTML = `<html><head>
<link rel="alternate" hreflang="en-us" href="https://shop.example/">
<link rel="alternate" hreflang="en-gb" href="https://shop.example/en-gb">
<link rel="alternate" hreflang="x-default" href="https://shop.example/">
</head><body>
<form id="localization_form"><select name="country_code"><option value="US">United States</option><option value="DE">Germany</option></select></form>
<p>Pay with Shop Pay, Apple Pay or PayPal. Afterpay available.</p>
</body></html>`;

describe('localization signals', () => {
  it('reads hreflang declarations (ignoring x-default)', () => {
    expect(hreflangTags(HTML).sort()).toEqual(['en-gb', 'en-us']);
  });
  it('reads countries from the country selector', () => {
    expect(selectorCountries(HTML)).toEqual(expect.arrayContaining(['US', 'DE']));
  });
  it('finds no selector countries on a store without one', () => {
    expect(selectorCountries('<p>value="GB"</p>')).toEqual([]);
  });
});

describe('buildMultiMarketInsights', () => {
  const insights = buildMultiMarketInsights({
    markets: ['US', 'GB', 'DE', 'FR', 'XX', 'gb'],
    haystack: HTML,
    html: HTML,
    currency: 'USD',
    failing: [
      { checkId: 'pdp.delivery_estimate', title: 'Delivery estimate near Add to cart' },
      { checkId: 'home.bestsellers', title: 'Bestsellers on the homepage' },
    ],
  });
  const by = Object.fromEntries(insights.markets.map((m) => [m.code, m]));

  it('keeps the main market first, drops duplicates and unknown codes', () => {
    expect(insights.markets.map((m) => m.code)).toEqual(['US', 'GB', 'DE', 'FR']);
    expect(by.US?.primary).toBe(true);
    expect(by.GB?.primary).toBe(false);
  });
  it('classifies each market’s storefront from what is on the page', () => {
    expect(by.GB?.localization.status).toBe('dedicated');
    expect(by.DE?.localization.status).toBe('selector');
    expect(by.FR?.localization.status).toBe('none');
    expect(by.US?.localization.localCurrencyShown).toBe(true);
    expect(by.GB?.localization.localCurrencyShown).toBe(false);
    expect(insights.localizedMarkets.sort()).toEqual(['GB', 'US']);
  });
  it('recommends a storefront for markets with none, and missing local payments', () => {
    expect(by.FR?.improvements[0]?.title).toMatch(/Set up a France storefront/);
    expect(by.GB?.improvements.some((a) => /Klarna/.test(a.title))).toBe(true);
    // Only market-relevant store findings are carried over.
    expect(by.GB?.improvements.some((a) => /Delivery estimate/.test(a.title))).toBe(true);
    expect(by.GB?.improvements.some((a) => /Bestsellers/.test(a.title))).toBe(false);
  });
  it('suggests labelled, market-specific tests', () => {
    expect(by.FR?.abTests.some((t) => /Local-currency prices/.test(t.name))).toBe(true);
    expect(by.GB?.abTests.some((t) => /Klarna/.test(t.name))).toBe(true);
    for (const m of insights.markets)
      for (const t of m.abTests) expect(t.audience).toBe(`Visitors from ${m.name}`);
  });
  it('caps the number of markets', () => {
    const many = buildMultiMarketInsights({
      markets: ['US', 'GB', 'DE', 'FR', 'NL', 'ES', 'IT', 'SE'],
      haystack: '',
      html: '',
    });
    expect(many.markets).toHaveLength(MAX_MARKETS);
  });
});

describe('market shares (merchant-reported split)', () => {
  const HTML_US = `<html><head><link rel="alternate" hreflang="en-us" href="/"></head><body>
    <p>Shop Pay · Apple Pay · PayPal</p></body></html>`;
  const insights = buildMultiMarketInsights({
    markets: ['US', 'CA', 'GB', 'AU'],
    haystack: HTML_US,
    html: HTML_US,
    currency: 'USD',
    shares: { US: 65, GB: 20, CA: 7.5, AU: 7.5 },
  });

  it('orders countries by share and keeps the reported numbers', () => {
    expect(insights.sharesReported).toBe(true);
    expect(insights.markets.map((m) => [m.code, m.share])).toEqual([
      ['US', 65],
      ['GB', 20],
      ['CA', 7.5],
      ['AU', 7.5],
    ]);
    expect(insights.otherShare).toBe(0);
  });

  it('ranks fixes by how much of the business they reach', () => {
    const first = insights.focus[0];
    expect(first).toBeDefined();
    // The top fix must reach at least the US market (65%).
    expect(first?.markets.some((m) => m.code === 'US')).toBe(true);
    // Reach is the sum of shares of the markets the fix helps, never above 100.
    for (const f of insights.focus) {
      expect(f.reach).toBeLessThanOrEqual(100);
      expect(f.reach).toBe(f.markets.reduce((s, m) => s + m.share, 0));
    }
    // A fix for a 20% market ranks above one only for a 7.5% market at the same priority.
    const gb = insights.focus.findIndex((f) => /United Kingdom storefront/.test(f.title));
    const au = insights.focus.findIndex((f) => /an Australia storefront/.test(f.title));
    expect(gb).toBeGreaterThanOrEqual(0);
    if (au >= 0) expect(gb).toBeLessThan(au);
  });

  it('merges the same fix across markets (e.g. a pay-later method)', () => {
    const merged = insights.focus.find((f) => f.markets.length > 1);
    expect(merged).toBeDefined();
  });

  it('has no focus list or shares when the split is not given', () => {
    const plain = buildMultiMarketInsights({ markets: ['US', 'GB'], haystack: '', html: '' });
    expect(plain.sharesReported).toBe(false);
    expect(plain.focus).toEqual([]);
    expect(plain.markets[0]?.share).toBeNull();
  });
});

describe('every country can be chosen', () => {
  it('lists all countries with names and currencies', async () => {
    const { MARKET_CODES, ALL_MARKETS, COUNTRY_BY_CODE } = await import('../src/index');
    expect(MARKET_CODES.length).toBeGreaterThan(240);
    expect(COUNTRY_BY_CODE.BR).toEqual({ code: 'BR', name: 'Brazil', currency: 'BRL' });
    expect(ALL_MARKETS.find((m) => m.code === 'US')?.researched).toBe(true);
    expect(ALL_MARKETS.find((m) => m.code === 'BR')?.researched).toBe(false);
    expect(new Set(MARKET_CODES).size).toBe(MARKET_CODES.length);
  });

  it('gives countries without a playbook a labelled general report', () => {
    const r = buildMultiMarketInsights({
      markets: ['US', 'BR', 'DK'],
      haystack: 'PayPal',
      html: '',
      currency: 'USD',
    });
    const by = Object.fromEntries(r.markets.map((m) => [m.code, m]));
    expect(by.BR?.name).toBe('Brazil');
    expect(by.BR?.generic).toBe(true);
    expect(by.BR?.currency).toBe('BRL');
    expect(by.BR?.abTests.some((t) => /BRL/.test(t.change))).toBe(true);
    // Denmark uses the researched Nordics playbook under its own name.
    expect(by.DK?.name).toBe('Denmark');
    expect(by.DK?.generic).toBe(false);
    expect(by.US?.generic).toBe(false);
  });
});
