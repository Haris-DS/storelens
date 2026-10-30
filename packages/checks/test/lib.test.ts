import { describe, expect, it } from 'vitest';
import {
  ADD_TO_CART_RE,
  countPrices,
  DELIVERY_ESTIMATE_RE,
  detectApps,
  distance,
  FREE_SHIPPING_THRESHOLD_RE,
  isAboveFold,
  looksLikePrice,
  parsePrice,
  tapTargetOk,
  verticalGap,
} from '../src/index.js';

describe('text patterns', () => {
  it('matches add-to-cart variants', () => {
    for (const t of [
      'Add to cart',
      'ADD TO BAG',
      'Buy it now',
      'In den Warenkorb',
      'Ajouter au panier',
    ]) {
      expect(ADD_TO_CART_RE.test(t)).toBe(true);
    }
    expect(ADD_TO_CART_RE.test('View cart')).toBe(false);
  });
  it('matches free-shipping thresholds', () => {
    for (const t of [
      'Free shipping on orders over $50',
      'FREE DELIVERY ON ORDERS ABOVE £75',
      'Spend $25 more for free shipping',
      "You're $21.00 away from free shipping!",
      'Free shipping from 60 €',
    ]) {
      expect(FREE_SHIPPING_THRESHOLD_RE.test(t)).toBe(true);
    }
    expect(FREE_SHIPPING_THRESHOLD_RE.test('Free shipping on all orders')).toBe(false);
  });
  it('matches delivery estimates', () => {
    expect(DELIVERY_ESTIMATE_RE.test('Order within 2 hours to receive it by Friday')).toBe(true);
    expect(DELIVERY_ESTIMATE_RE.test('Estimated delivery: 3-5 business days')).toBe(true);
    expect(DELIVERY_ESTIMATE_RE.test('Get it by Tue, Nov 4')).toBe(true);
    expect(DELIVERY_ESTIMATE_RE.test('Soft cotton hoodie')).toBe(false);
  });
});

describe('prices', () => {
  it('recognizes and parses common formats', () => {
    expect(looksLikePrice('$29.99')).toBe(true);
    expect(looksLikePrice('29,99 €')).toBe(true);
    expect(looksLikePrice('Rs. 1,299')).toBe(true);
    expect(looksLikePrice('USD 20')).toBe(true);
    expect(looksLikePrice('Size 42')).toBe(false);
    expect(parsePrice('$1,299.50')).toBe(1299.5);
    expect(parsePrice('1.299,50 €')).toBe(1299.5);
    expect(parsePrice('£20')).toBe(20);
    expect(parsePrice('no price')).toBeNull();
  });
  it('counts distinct prices', () => {
    expect(countPrices('Was $49.00 now $39.00 — $39.00 today')).toBe(2);
  });
});

describe('geometry', () => {
  it('computes gaps, distances, fold and tap targets', () => {
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 0, y: 80, w: 100, h: 20 };
    expect(verticalGap(a, b)).toBe(30);
    expect(distance(a, b)).toBe(30);
    expect(distance(a, { x: 200, y: 100, w: 10, h: 10 })).toBeCloseTo(Math.hypot(100, 50));
    expect(isAboveFold({ x: 0, y: 800, w: 10, h: 100 }, { width: 390, height: 844 })).toBe(true);
    expect(isAboveFold({ x: 0, y: 844, w: 10, h: 100 }, { width: 390, height: 844 })).toBe(false);
    expect(tapTargetOk({ x: 0, y: 0, w: 44, h: 44 }, 44)).toBe(true);
    expect(tapTargetOk({ x: 0, y: 0, w: 44, h: 30 }, 44)).toBe(false);
  });
});

describe('detectApps', () => {
  it('maps script URLs to app categories without duplicates', () => {
    const apps = detectApps([
      'https://cdn.judge.me/widget_v3/judgeme.js',
      'https://cdn.judge.me/shopify_v2.js',
      'https://static.klaviyo.com/onsite/js/klaviyo.js',
      'https://cdn.shopify.com/s/files/1/0000/theme.js',
    ]);
    expect(apps.map((a) => `${a.name}:${a.category}`).sort()).toEqual([
      'Judge.me:reviews',
      'Klaviyo:email_sms_marketing',
    ]);
  });
});
