import { describe, expect, it } from 'vitest';
import { computeStoreInsights } from '../src/store-insights';
import type { ShopifyOrderLite } from '../src/shopify-connect';

// 20 orders: 14 US, 4 GB, 2 CA; Fridays 18:00 UTC busy; 12 discounted; 3 returning.
function orders(): ShopifyOrderLite[] {
  const out: ShopifyOrderLite[] = [];
  for (let i = 0; i < 20; i++) {
    const friday = i < 12;
    const date = friday
      ? `2026-11-${String(6 + (i % 3) * 7).padStart(2, '0')}T18:15:00Z`
      : `2026-11-03T09:00:00Z`;
    out.push({
      createdAt: date,
      total: '90.00',
      refunded: i === 0 ? '90.00' : '0',
      country: i < 14 ? 'US' : i < 18 ? 'GB' : 'CA',
      channel: i < 18 ? 'web' : 'pos',
      discount: i < 12 ? '10.00' : '0',
      customerOrders: i < 3 ? 4 : 1,
      lineItems: [{ title: 'Tee', quantity: 1, total: '90.00' }],
    });
  }
  out.push({ createdAt: '2026-11-04T10:00:00Z', total: '500', cancelled: true, country: 'DE' });
  return out;
}

describe('computeStoreInsights', () => {
  const r = computeStoreInsights(orders(), {
    timeZone: 'UTC',
    countryName: (c) => ({ US: 'United States', GB: 'United Kingdom', CA: 'Canada' })[c] ?? c,
  });

  it('splits sales by country and channel (cancelled orders excluded)', () => {
    expect(r.orders).toBe(20);
    expect(r.byCountry.map((c) => c.code)).toEqual(['US', 'GB', 'CA']);
    expect(r.byCountry[0]?.share).toBe(0.7);
    expect(r.byChannel[0]).toMatchObject({ channel: 'Online store', orders: 18 });
  });
  it('finds the busiest weekday and hour in the shop time zone', () => {
    expect(r.byWeekday[4]?.orders).toBe(12); // Friday
    expect(r.byHour[18]?.orders).toBe(12);
  });
  it('measures discounts, returning customers, refunds and items per order', () => {
    expect(r.discountedShare).toBe(0.6);
    expect(r.avgDiscountRate).toBe(0.1);
    expect(r.returningShare).toBe(0.15);
    expect(r.refundRate).toBe(0.05);
    expect(r.itemsPerOrder).toBe(1);
  });
  it('writes plain findings', () => {
    const text = r.findings.join(' ');
    expect(text).toMatch(/70% of orders ship to United States/);
    expect(text).toMatch(/Friday is the strongest day/);
    expect(text).toMatch(/60% of orders used a discount/);
    expect(text).toMatch(/Only 15% of orders come from returning customers/);
  });
  it('stays quiet when there are too few orders', () => {
    const few = computeStoreInsights(orders().slice(0, 3));
    expect(few.findings).toEqual([expect.stringMatching(/need at least 10 orders/)]);
  });
  it('leaves discount/returning unknown when the data was not fetched', () => {
    const bare = computeStoreInsights([{ createdAt: '2026-11-03T09:00:00Z', total: '10' }]);
    expect(bare.discountedShare).toBeNull();
    expect(bare.returningShare).toBeNull();
  });
});
