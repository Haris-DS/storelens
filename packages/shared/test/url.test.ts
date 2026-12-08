import { describe, expect, it } from 'vitest';
import { InvalidStoreUrlError, isThirdParty, normalizeStoreUrl } from '../src/index';

describe('normalizeStoreUrl', () => {
  it('adds https, keeps the pasted page path and drops query/hash', () => {
    expect(normalizeStoreUrl('MyStore.com/products/x?utm=1#top')).toEqual({
      url: 'https://mystore.com',
      hostname: 'mystore.com',
      domain: 'mystore.com',
      entryUrl: 'https://mystore.com/products/x',
    });
  });
  it('treats the homepage (with or without tracking params) as no entry page', () => {
    expect(normalizeStoreUrl('https://shop.com?ref=ig').entryUrl).toBeNull();
    expect(normalizeStoreUrl('https://shop.com/').entryUrl).toBeNull();
    expect(normalizeStoreUrl('shop.com//collections//all/').entryUrl).toBe(
      'https://shop.com/collections/all',
    );
  });
  it('keeps www in the url but strips it from the domain identity', () => {
    const r = normalizeStoreUrl('  https://www.Example.co.uk/  ');
    expect(r.url).toBe('https://www.example.co.uk');
    expect(r.hostname).toBe('www.example.co.uk');
    expect(r.domain).toBe('example.co.uk');
  });
  it('keeps http and non-default ports', () => {
    expect(normalizeStoreUrl('http://shop.example.com:8080/x').url).toBe(
      'http://shop.example.com:8080',
    );
    expect(normalizeStoreUrl('https://shop.example.com:443').url).toBe('https://shop.example.com');
  });
  it('rejects bad input with reasons', () => {
    const reason = (input: string) => {
      try {
        normalizeStoreUrl(input);
        return 'ok';
      } catch (e) {
        return e instanceof InvalidStoreUrlError ? e.reason : 'other';
      }
    };
    expect(reason('')).toBe('empty');
    expect(reason('ftp://example.com')).toBe('scheme');
    expect(reason('https://user:pw@example.com')).toBe('credentials');
    expect(reason('127.0.0.1')).toBe('ip_literal');
    expect(reason('http://[::1]/')).toBe('ip_literal');
    expect(reason('localhost')).toBe('localhost');
    expect(reason('http://shop.localhost')).toBe('localhost');
    expect(reason('mystore')).toBe('no_tld');
    expect(reason('intranet.local')).toBe('reserved_tld');
    expect(reason('http://exa mple.com')).toBe('unparseable');
  });
});

describe('isThirdParty', () => {
  it('treats the store and its subdomains as first party', () => {
    expect(isThirdParty('https://www.mystore.com/a.js', 'mystore.com')).toBe(false);
    expect(isThirdParty('https://cdn.mystore.com/a.js', 'www.mystore.com')).toBe(false);
    expect(isThirdParty('https://cdn.shopify.com/a.js', 'mystore.com')).toBe(true);
    expect(isThirdParty('not a url', 'mystore.com')).toBe(false);
  });
});
