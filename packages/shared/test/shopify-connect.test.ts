import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { computeStoreSnapshot, normalizeShopDomain, pctChange } from '../src/shopify-connect';
import {
  decryptSecret,
  encryptSecret,
  verifyShopifyOAuthHmac,
  verifyShopifyWebhookHmac,
} from '../src/server';

describe('normalizeShopDomain', () => {
  it('accepts handles, myshopify domains and admin URLs', () => {
    expect(normalizeShopDomain('acme')).toBe('acme.myshopify.com');
    expect(normalizeShopDomain('https://Acme-Store.myshopify.com/admin')).toBe(
      'acme-store.myshopify.com',
    );
    expect(normalizeShopDomain('https://admin.shopify.com/store/acme/orders')).toBe(
      'acme.myshopify.com',
    );
  });
  it('rejects custom domains and junk', () => {
    expect(normalizeShopDomain('acme.com')).toBeNull();
    expect(normalizeShopDomain('evil.myshopify.com.attacker.io')).toBeNull();
    expect(normalizeShopDomain('')).toBeNull();
  });
});

describe('Shopify HMAC', () => {
  const secret = 'shpss_test_secret';
  it('verifies the OAuth query hmac', () => {
    const q = new URLSearchParams({
      code: 'abc',
      shop: 'acme.myshopify.com',
      state: 'xyz',
      timestamp: '1700000000',
    });
    const msg = 'code=abc&shop=acme.myshopify.com&state=xyz&timestamp=1700000000';
    q.set('hmac', createHmac('sha256', secret).update(msg).digest('hex'));
    expect(verifyShopifyOAuthHmac(q, secret)).toBe(true);
    q.set('shop', 'other.myshopify.com');
    expect(verifyShopifyOAuthHmac(q, secret)).toBe(false);
  });
  it('verifies webhook bodies', () => {
    const body = '{"id":1}';
    const sig = createHmac('sha256', secret).update(body).digest('base64');
    expect(verifyShopifyWebhookHmac(body, sig, secret)).toBe(true);
    expect(verifyShopifyWebhookHmac(body + ' ', sig, secret)).toBe(false);
    expect(verifyShopifyWebhookHmac(body, null, secret)).toBe(false);
  });
});

describe('encryptSecret', () => {
  it('round-trips and fails with the wrong key', () => {
    const enc = encryptSecret('shpat_123', 'k1');
    expect(enc).not.toContain('shpat_123');
    expect(decryptSecret(enc, 'k1')).toBe('shpat_123');
    expect(() => decryptSecret(enc, 'k2')).toThrow();
  });
});

describe('computeStoreSnapshot', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('sums revenue net of refunds, skips cancelled and out-of-range orders', () => {
    const s = computeStoreSnapshot(
      [
        {
          createdAt: '2026-12-09T10:00:00Z',
          total: '100.00',
          lineItems: [{ title: 'Tee', quantity: 2, total: '100.00' }],
        },
        {
          createdAt: '2026-12-08T10:00:00Z',
          total: '50.00',
          refunded: '10.00',
          lineItems: [{ title: 'Cap', quantity: 1, total: '50.00' }],
        },
        { createdAt: '2026-12-07T10:00:00Z', total: '999.00', cancelled: true },
        { createdAt: '2026-10-01T10:00:00Z', total: '999.00' },
      ],
      { rangeDays: 30, currency: 'USD', now, previous: { revenue: 70, orders: 1 } },
    );
    expect(s.orders).toBe(2);
    expect(s.revenue).toBe(140);
    expect(s.refunds).toBe(10);
    expect(s.aov).toBe(70);
    expect(s.daily).toHaveLength(30);
    expect(s.topProducts[0]).toEqual({ title: 'Tee', revenue: 100, quantity: 2 });
    expect(pctChange(s.revenue, s.previous?.revenue)).toBe(100);
  });
});
