import { describe, expect, it } from 'vitest';
import { DnsGuard } from '../../src/net/ssrf.js';
import { AuditError } from '../../src/pipeline/errors.js';
import { validateUrl } from '../../src/pipeline/steps/validate-url.js';

const publicGuard = new DnsGuard({ lookup: async () => ['23.227.38.65'] });

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof AuditError ? e.code : 'other';
  }
}

describe('validateUrl', () => {
  it('normalizes and resolves a public store', async () => {
    const v = await validateUrl('MyStore.com/products/x', publicGuard);
    expect(v.url).toBe('https://mystore.com');
    expect(v.domain).toBe('mystore.com');
    expect(v.addresses).toEqual(['23.227.38.65']);
  });
  it('maps syntactic problems to INVALID_URL and local targets to BLOCKED_IP', async () => {
    expect(await codeOf(validateUrl('', publicGuard))).toBe('INVALID_URL');
    expect(await codeOf(validateUrl('ftp://x.com', publicGuard))).toBe('INVALID_URL');
    expect(await codeOf(validateUrl('nodots', publicGuard))).toBe('INVALID_URL');
    expect(await codeOf(validateUrl('127.0.0.1', publicGuard))).toBe('BLOCKED_IP');
    expect(await codeOf(validateUrl('localhost:3000', publicGuard))).toBe('BLOCKED_IP');
    expect(await codeOf(validateUrl('router.local', publicGuard))).toBe('BLOCKED_IP');
  });
  it('maps DNS outcomes to BLOCKED_IP / DNS_FAILED', async () => {
    const privateGuard = new DnsGuard({ lookup: async () => ['192.168.0.10'] });
    expect(await codeOf(validateUrl('intranet-shop.com', privateGuard))).toBe('BLOCKED_IP');
    const nxGuard = new DnsGuard({
      lookup: async () => {
        throw new Error('ENOTFOUND');
      },
    });
    expect(await codeOf(validateUrl('does-not-exist.example.com', nxGuard))).toBe('DNS_FAILED');
  });
});
