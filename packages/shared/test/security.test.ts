import { describe, expect, it } from 'vitest';
import { MagicLinkInputSchema, effectiveRole, isSafeRedirectPath, safeRedirectPath } from '../src';
import { hashIp, rateLimitIpKey } from '../src/server';

describe('isSafeRedirectPath', () => {
  it('accepts same-site paths', () => {
    for (const p of ['/', '/dashboard', '/audits/abc/report?x=1#top', '/r/tok'])
      expect(isSafeRedirectPath(p), p).toBe(true);
  });

  it('rejects anything a browser could resolve to another origin', () => {
    for (const p of [
      '//evil.com',
      '/\\evil.com',
      '\\\\evil.com',
      '/\t/evil.com',
      '/\n/evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      'dashboard',
      '',
      null,
      undefined,
      `/${'a'.repeat(600)}`,
    ])
      expect(isSafeRedirectPath(p), String(p)).toBe(false);
  });

  it('falls back when unsafe', () => {
    expect(safeRedirectPath('/\\evil.com', '/dashboard')).toBe('/dashboard');
    expect(safeRedirectPath('/report', '/dashboard')).toBe('/report');
  });

  it('is enforced by the magic-link schema', () => {
    expect(MagicLinkInputSchema.safeParse({ email: 'a@b.co', next: '/\\evil.com' }).success).toBe(
      false,
    );
    expect(MagicLinkInputSchema.safeParse({ email: 'a@b.co', next: '/audits/1' }).success).toBe(
      true,
    );
  });
});

describe('rateLimitIpKey', () => {
  it('keeps IPv4 as-is and unwraps IPv4-mapped IPv6', () => {
    expect(rateLimitIpKey(' 203.0.113.7 ')).toBe('203.0.113.7');
    expect(rateLimitIpKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('buckets IPv6 by /64 so rotating addresses does not reset limits', () => {
    const a = rateLimitIpKey('2001:db8:abcd:12:1::1');
    const b = rateLimitIpKey('2001:0db8:abcd:0012:ffff:ffff:ffff:fffe');
    const c = rateLimitIpKey('[2001:db8:abcd:12::99%eth0]');
    expect(a).toBe('2001:db8:abcd:12::/64');
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(rateLimitIpKey('2001:db8:abcd:13::1')).not.toBe(a);
    expect(hashIp('2001:db8:abcd:12::1', 's')).toBe(hashIp('2001:db8:abcd:12::2', 's'));
  });

  it('leaves unparseable input alone', () => {
    expect(rateLimitIpKey('not-an-ip')).toBe('not-an-ip');
  });
});

describe('effectiveRole', () => {
  it('keeps staff powers only while the account is active', () => {
    expect(effectiveRole('superadmin', 'active')).toBe('superadmin');
    expect(effectiveRole('admin', 'active')).toBe('admin');
    for (const status of ['pending', 'suspended', 'rejected']) {
      expect(effectiveRole('admin', status)).toBe('user');
      expect(effectiveRole('superadmin', status)).toBe('user');
    }
    expect(effectiveRole('user', 'active')).toBe('user');
  });
});
