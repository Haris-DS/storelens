import { describe, expect, it } from 'vitest';
import { buildPixelLoader, sanitizePixels, settingsFindings } from '../src/shopify-control';

describe('sanitizePixels', () => {
  it('keeps valid ids and rejects anything else', () => {
    const { pixels, errors } = sanitizePixels({
      ga4: 'g-abc123xyz',
      meta: '123456789012345',
      tiktok: "C123');alert(1);//",
      clarity: '',
    });
    expect(pixels).toEqual({ ga4: 'G-ABC123XYZ', meta: '123456789012345' });
    expect(errors.tiktok).toBeTruthy();
  });
});

describe('buildPixelLoader', () => {
  it('embeds only validated ids', () => {
    const js = buildPixelLoader({ ga4: 'G-ABC123', meta: '1"; evil()' });
    expect(js).toContain('"G-ABC123"');
    expect(js).not.toContain('evil');
    expect(js).not.toContain('fbq(');
  });
});

describe('settingsFindings', () => {
  it('flags target-market gaps', () => {
    const f = settingsFindings({
      targetMarket: 'DE',
      currency: 'USD',
      presentmentCurrencies: ['USD'],
      shipsToCountries: ['US', 'CA', 'GB', 'FR'],
      taxesIncluded: false,
      wallets: ['APPLE_PAY'],
    });
    const titles = f.map((x) => x.title).join(' | ');
    expect(titles).toMatch(/don’t include DE/);
    expect(titles).toMatch(/without VAT/);
    expect(titles).toMatch(/EUR/);
    expect(titles).toMatch(/Shop Pay is off/);
    expect(titles).not.toMatch(/Apple Pay is off/);
  });
  it('is quiet for a well-configured store', () => {
    expect(
      settingsFindings({
        targetMarket: 'US',
        currency: 'USD',
        presentmentCurrencies: ['USD'],
        shipsToCountries: ['US'],
        taxesIncluded: false,
        wallets: ['SHOPIFY_PAY', 'APPLE_PAY', 'GOOGLE_PAY'],
      }),
    ).toEqual([]);
  });
});
