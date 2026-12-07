import { describe, expect, it } from 'vitest';
import {
  ADD_TO_CART_RE,
  countPrices,
  COUNTDOWN_RE,
  DELIVERY_ESTIMATE_RE,
  detectApps,
  distance,
  EMPTY_CART_RE,
  FREE_SHIPPING_RE,
  FREE_SHIPPING_THRESHOLD_RE,
  GUARANTEE_RE,
  isAboveFold,
  looksLikePrice,
  parsePrice,
  POLICY_TEXT,
  RETURNS_RE,
  REVIEWS_RE,
  SHIPPING_RE,
  SOLD_OUT_RE,
  tapTargetOk,
  verticalGap,
} from '../src/index';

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

describe('text patterns: non-Latin scripts and accents (Unicode word edges)', () => {
  it('matches add-to-cart buttons in every supported language', () => {
    for (const t of [
      'Ajouter au panier',
      'In den Warenkorb',
      'Añadir al carrito',
      'Добавить в корзину',
      'カートに追加',
      'カートに入れる',
      '加入购物车',
      'أضف إلى السلة',
    ]) {
      expect(ADD_TO_CART_RE.test(t), t).toBe(true);
    }
    // Still whole words only, in every script.
    for (const t of [
      'Additional info',
      'Purchased 3 times',
      'Xadd to cart',
      'добавить в корзинух',
    ]) {
      expect(ADD_TO_CART_RE.test(t), t).toBe(false);
    }
  });
  it('matches words that start or end with an accented letter', () => {
    expect(SOLD_OUT_RE.test('Épuisé')).toBe(true);
    expect(POLICY_TEXT.privacy.test('Politique de confidentialité')).toBe(true);
    expect(SHIPPING_RE.test('Envío')).toBe(true);
    // An accented letter is part of the word: no match inside "éreviews".
    expect(REVIEWS_RE.test('éreviews')).toBe(false);
  });
  it('behaves exactly like before on English text', () => {
    expect(FREE_SHIPPING_RE.test('Free express shipping on everything')).toBe(true);
    expect(FREE_SHIPPING_RE.test('carefree shipping')).toBe(false);
    expect(RETURNS_RE.test('30-day returns')).toBe(true);
    expect(RETURNS_RE.test('returnable')).toBe(false);
    expect(GUARANTEE_RE.test('Risk-free trial')).toBe(true);
    expect(REVIEWS_RE.test('Read 212 reviews')).toBe(true);
    expect(REVIEWS_RE.test('previews')).toBe(false);
    expect(SOLD_OUT_RE.test('Sold out')).toBe(true);
  });
});

describe('COUNTDOWN_RE', () => {
  it('counts running countdown timers', () => {
    for (const t of [
      '02:14:33',
      'Sale ends in 02:14:09',
      'Hurry! Offer ends in 09:59',
      '09:59 left',
      'Time left: 14:59',
      'Order within 2h 15m for same-day dispatch',
      'Offer ends in 1h 23m 45s',
      '02 Days 14 Hours 33 Minutes 10 Seconds',
      '14 hrs 33 mins 10 secs',
      'Ends in 2 hours 15 minutes',
    ]) {
      expect(COUNTDOWN_RE.test(t), t).toBe(true);
    }
  });
  it('does not count opening hours, dispatch cut-offs or plain durations', () => {
    for (const t of [
      'Open daily 9:00–17:00',
      'Customer service Mon–Fri 09:00 - 17:30',
      'Phone support 8:30am–5:30pm',
      'Order before 2:00pm for same-day dispatch',
      'Order by 14:00 for next-day delivery',
      'Orders placed before 13:00 GMT ship the same day',
      'Opening hours 10:00 to 18:00',
      'Sale ends at 23:59:59',
      'Battery life: 12 hours 30 minutes',
      'Ratio 16:9',
    ]) {
      expect(COUNTDOWN_RE.test(t), t).toBe(false);
    }
  });
});

describe('EMPTY_CART_RE', () => {
  it('matches empty-cart messages', () => {
    for (const t of [
      'Your cart is empty',
      'Your shopping cart is currently empty.',
      'You have no items in your shopping cart.',
      'Votre panier est vide',
      'Ваша корзина пуста',
      'カートは空です',
      '购物车是空的',
    ]) {
      expect(EMPTY_CART_RE.test(t), t).toBe(true);
    }
    expect(EMPTY_CART_RE.test('Your cart (2 items) · Subtotal $98.00')).toBe(false);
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
