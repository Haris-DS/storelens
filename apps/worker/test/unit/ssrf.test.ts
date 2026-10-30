import { describe, expect, it } from 'vitest';
import {
  BlockedAddressError,
  DnsGuard,
  DnsResolutionError,
  isBlockedIp,
  resolvePublicAddresses,
} from '../../src/net/ssrf.js';

describe('isBlockedIp', () => {
  it('blocks private, loopback, link-local, CGNAT, multicast and reserved IPv4', () => {
    for (const ip of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.3.4',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '240.0.0.1',
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
  });
  it('allows public IPv4', () => {
    for (const ip of ['8.8.8.8', '23.227.38.65', '104.16.0.1', '1.1.1.1']) {
      expect(isBlockedIp(ip), ip).toBe(false);
    }
  });
  it('blocks loopback, link-local, unique-local, v4-mapped private and transition IPv6', () => {
    for (const ip of [
      '::1',
      '::',
      'fe80::1',
      'fc00::1',
      'fd12::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '2002:0a00:0001::1',
      '2001:0::1',
      'ff02::1',
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
  });
  it('allows public IPv6 and v4-mapped public', () => {
    expect(isBlockedIp('2606:4700::6810:84e5')).toBe(false);
    expect(isBlockedIp('::ffff:8.8.8.8')).toBe(false);
  });
  it('treats garbage as blocked', () => {
    expect(isBlockedIp('not-an-ip')).toBe(true);
  });
});

describe('resolvePublicAddresses / DnsGuard', () => {
  it('returns addresses when all are public', async () => {
    const addrs = await resolvePublicAddresses('shop.example', {
      lookup: async () => ['23.227.38.65', '2606:4700::1'],
    });
    expect(addrs).toEqual(['23.227.38.65', '2606:4700::1']);
  });
  it('refuses when any address is private (mixed records)', async () => {
    await expect(
      resolvePublicAddresses('evil.example', { lookup: async () => ['8.8.8.8', '10.0.0.1'] }),
    ).rejects.toBeInstanceOf(BlockedAddressError);
  });
  it('wraps lookup failures', async () => {
    await expect(
      resolvePublicAddresses('nx.example', {
        lookup: async () => {
          throw new Error('ENOTFOUND');
        },
      }),
    ).rejects.toBeInstanceOf(DnsResolutionError);
  });
  it('allows private targets only when explicitly enabled', async () => {
    await expect(
      resolvePublicAddresses('local.test', { lookup: async () => ['127.0.0.1'] }),
    ).rejects.toBeInstanceOf(BlockedAddressError);
    await expect(
      resolvePublicAddresses('local.test', {
        lookup: async () => ['127.0.0.1'],
        allowPrivate: true,
      }),
    ).resolves.toEqual(['127.0.0.1']);
  });
  it('caches resolutions per host and pins them for the audit', async () => {
    let calls = 0;
    const guard = new DnsGuard({
      lookup: async () => {
        calls += 1;
        return calls === 1 ? ['8.8.8.8'] : ['10.0.0.1']; // a rebinding attempt on the 2nd lookup
      },
    });
    await expect(guard.resolve('store.example')).resolves.toEqual(['8.8.8.8']);
    await expect(guard.resolve('STORE.example')).resolves.toEqual(['8.8.8.8']);
    expect(calls).toBe(1);
    expect(await guard.isAllowed('store.example')).toBe(true);
    expect(await guard.snapshot()).toEqual([{ hostname: 'store.example', addresses: ['8.8.8.8'] }]);
  });
  it('does not cache failures', async () => {
    let calls = 0;
    const guard = new DnsGuard({
      lookup: async () => {
        calls += 1;
        if (calls === 1) throw new Error('temporary');
        return ['8.8.8.8'];
      },
    });
    expect(await guard.isAllowed('flaky.example')).toBe(false);
    expect(await guard.isAllowed('flaky.example')).toBe(true);
  });
});
