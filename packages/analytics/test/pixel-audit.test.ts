import { describe, expect, it } from 'vitest';
import { classifyPixelRequest } from '@storelens/shared';
import { buildPixelAudit } from '../src/pixel-audit';

describe('classifyPixelRequest', () => {
  it('recognises tracking beacons and pulls the account ID', () => {
    expect(
      classifyPixelRequest(
        'https://region1.google-analytics.com/g/collect?v=2&tid=G-KB1068K0E6&en=page_view',
      ),
    ).toEqual({ key: 'ga4', id: 'G-KB1068K0E6' });
    expect(classifyPixelRequest('https://www.facebook.com/tr/?id=123456789&ev=PageView')).toEqual({
      key: 'meta',
      id: '123456789',
    });
    expect(classifyPixelRequest('https://bat.bing.com/action/0?ti=5555555&evt=pageLoad')?.id).toBe(
      '5555555',
    );
    expect(classifyPixelRequest('https://cdn.shopify.com/s/files/theme.js')).toBeNull();
  });
});

describe('buildPixelAudit', () => {
  const pages = [
    {
      pageType: 'home',
      url: 'https://s.example/',
      html: '<script src="https://www.googletagmanager.com/gtag/js?id=G-AAAA1111"></script><script src="https://static.hotjar.com/c/hotjar-1.js"></script>',
      pixelHits: [
        { key: 'ga4', count: 2, ids: ['G-AAAA1111'] },
        { key: 'tiktok', count: 3, ids: [] },
      ],
    },
    {
      pageType: 'product',
      url: 'https://s.example/products/a',
      html: '<script>webPixelsConfigList:[{"id":"1","type":"APP"}]</script>',
      pixelHits: [{ key: 'ga4', count: 1, ids: ['G-BBBB2222'] }],
    },
  ];
  const audit = buildPixelAudit(pages);
  const by = Object.fromEntries(audit.rows.map((r) => [r.key, r]));

  it('marks tags that sent data as firing, with the pages and IDs', () => {
    expect(by.ga4?.status).toBe('firing');
    expect(by.ga4?.firedOn).toEqual(['home', 'product']);
    expect(by.ga4?.ids).toEqual(expect.arrayContaining(['G-AAAA1111', 'G-BBBB2222']));
  });
  it('attributes firing tags without a script to a Shopify app', () => {
    expect(by.tiktok?.status).toBe('firing');
    expect(by.tiktok?.via).toBe('shopify_app');
  });
  it('flags installed-but-silent tags and missing essentials', () => {
    expect(by.hotjar?.status).toBe('installed');
    expect(by.meta?.status).toBe('missing');
    expect(audit.issues.join(' ')).toMatch(/Hotjar is installed but sent no data/);
    expect(audit.issues.join(' ')).toMatch(/2 Google Analytics 4 IDs/);
  });
  it('does not list optional tags that are absent', () => {
    expect(by.reddit).toBeUndefined();
  });
  it('does not claim tags are silent when the audit recorded no network traffic', () => {
    const old = buildPixelAudit([{ pageType: 'home', url: 'x', html: pages[0]?.html }]);
    expect(old.networkObserved).toBe(false);
    expect(old.issues.join(' ')).not.toMatch(/sent no data/);
  });
});
