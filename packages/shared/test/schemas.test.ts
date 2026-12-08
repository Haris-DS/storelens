import { describe, expect, it } from 'vitest';
import {
  CheckResultSchema,
  CreateAuditInputSchema,
  LeadInputSchema,
  MagicLinkInputSchema,
  type Evidence,
} from '../src/index';
import { contentHash, hashIp, randomToken, safeEqual } from '../src/server';

const evidence: Evidence = {
  kind: 'element',
  pageType: 'product',
  device: 'mobile',
  pageUrl: 'https://example.com/products/x',
  selector: 'form[action="/cart/add"] button[type=submit]',
  note: 'The add-to-cart button is below the first screen on mobile.',
};

describe('CheckResultSchema', () => {
  it('requires evidence for pass/fail/warning', () => {
    expect(
      CheckResultSchema.safeParse({ status: 'fail', confidence: 0.9, evidence: [] }).success,
    ).toBe(false);
    expect(
      CheckResultSchema.safeParse({ status: 'fail', confidence: 0.9, evidence: [evidence] })
        .success,
    ).toBe(true);
  });
  it('allows not_detectable without evidence', () => {
    expect(
      CheckResultSchema.safeParse({ status: 'not_detectable', confidence: 0, evidence: [] })
        .success,
    ).toBe(true);
  });
  it('bounds impact/effort/confidence', () => {
    expect(
      CheckResultSchema.safeParse({ status: 'pass', confidence: 1.2, evidence: [evidence] })
        .success,
    ).toBe(false);
    expect(
      CheckResultSchema.safeParse({
        status: 'pass',
        confidence: 1,
        impact: 6,
        evidence: [evidence],
      }).success,
    ).toBe(false);
  });
});

describe('API input schemas', () => {
  it('validates create-audit input', () => {
    expect(
      CreateAuditInputSchema.safeParse({ url: 'mystore.com', turnstileToken: 't' }).success,
    ).toBe(true);
    expect(CreateAuditInputSchema.safeParse({ url: 'a', turnstileToken: 't' }).success).toBe(false);
    expect(
      CreateAuditInputSchema.safeParse({
        url: 'mystore.com',
        turnstileToken: 't',
        notifyEmail: 'nope',
      }).success,
    ).toBe(false);
  });
  it('rejects honeypot submissions on leads', () => {
    expect(LeadInputSchema.safeParse({ name: 'A', email: 'a@b.co', website: 'spam' }).success).toBe(
      false,
    );
    expect(LeadInputSchema.safeParse({ name: 'A', email: 'a@b.co', website: '' }).success).toBe(
      true,
    );
  });
  it('accepts only known lead sources', () => {
    const base = { name: 'A', email: 'a@b.co' };
    expect(LeadInputSchema.safeParse({ ...base, source: 'ai-chat' }).success).toBe(true);
    expect(LeadInputSchema.safeParse({ ...base, source: 'landing' }).success).toBe(true);
    expect(LeadInputSchema.safeParse({ ...base, source: 'report' }).success).toBe(false);
  });
  it('only allows relative next paths for magic links', () => {
    expect(
      MagicLinkInputSchema.safeParse({ email: 'a@b.co', next: '/audits/1/report' }).success,
    ).toBe(true);
    expect(MagicLinkInputSchema.safeParse({ email: 'a@b.co', next: '//evil.com' }).success).toBe(
      false,
    );
    expect(
      MagicLinkInputSchema.safeParse({ email: 'a@b.co', next: 'https://evil.com' }).success,
    ).toBe(false);
  });
});

describe('server helpers', () => {
  it('hashes IPs with a secret and never returns the raw IP', () => {
    const h = hashIp('203.0.113.5', 'secret');
    expect(h).toHaveLength(64);
    expect(h).not.toContain('203');
    expect(hashIp('203.0.113.5', 'other')).not.toBe(h);
  });
  it('produces stable content hashes regardless of key order', () => {
    expect(contentHash({ a: 1, b: [{ d: 2, c: 3 }] })).toBe(
      contentHash({ b: [{ c: 3, d: 2 }], a: 1 }),
    );
    expect(contentHash({ a: 1 })).not.toBe(contentHash({ a: 2 }));
  });
  it('generates url-safe tokens and compares safely', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(safeEqual(t, t)).toBe(true);
    expect(safeEqual(t, `${t}x`)).toBe(false);
  });
});

describe('CreateAuditInputSchema additionalMarkets', () => {
  const base = { url: 'https://shop.example', turnstileToken: 't' };
  it('accepts up to five extra markets and upper-cases them', () => {
    const r = CreateAuditInputSchema.parse({ ...base, additionalMarkets: ['us', 'de'] });
    expect(r.additionalMarkets).toEqual(['US', 'DE']);
  });
  it('rejects more than five or malformed codes', () => {
    expect(
      CreateAuditInputSchema.safeParse({
        ...base,
        additionalMarkets: ['US', 'DE', 'FR', 'NL', 'ES', 'IT'],
      }).success,
    ).toBe(false);
    expect(CreateAuditInputSchema.safeParse({ ...base, additionalMarkets: ['USA'] }).success).toBe(
      false,
    );
  });
});

describe('CreateAuditInputSchema marketShares', () => {
  const base = { url: 'https://shop.example', turnstileToken: 't' };
  it('accepts a split that adds up to 100% or less', () => {
    const r = CreateAuditInputSchema.parse({
      ...base,
      marketShares: { US: 65, GB: 20, CA: 7.5, AU: 7.5 },
    });
    expect(r.marketShares?.US).toBe(65);
  });
  it('rejects a split above 100% or out-of-range values', () => {
    expect(
      CreateAuditInputSchema.safeParse({ ...base, marketShares: { US: 80, GB: 30 } }).success,
    ).toBe(false);
    expect(CreateAuditInputSchema.safeParse({ ...base, marketShares: { US: 120 } }).success).toBe(
      false,
    );
  });
});
