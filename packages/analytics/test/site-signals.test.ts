import { describe, expect, it } from 'vitest';
import {
  buildLenses,
  buildSiteSignals,
  detectTracking,
  scoreVerdict,
  seoChecks,
  analyticsChecks,
  shopifyWebPixels,
  trackingIds,
  signalScore,
  type CapturedPage,
} from '../src';

const homeHtml = `<html lang="en"><head><title>Harbor &amp; Pine — Linen clothing</title>
<meta name="description" content="Breathable linen shirts and trousers, made to last. Free UK delivery over £75 and 30-day returns.">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC1234"></script>
<script src="https://connect.facebook.net/en_US/fbevents.js"></script>
</head><body></body></html>`;

const productHtml = `<html><head>
<link rel="canonical" href="https://shop.example/products/linen-shirt">
<meta property="og:title" content="Linen Shirt"><meta property="og:image" content="https://cdn/x.jpg">
</head></html>`;

const pages: CapturedPage[] = [
  {
    pageType: 'home',
    url: 'https://shop.example/',
    title: 'Harbor & Pine — Linen clothing',
    html: homeHtml,
    lang: 'en',
    headings: [{ level: 1, text: 'Linen, made to last' }],
    jsonLd: [],
    scriptHosts: ['www.googletagmanager.com', 'connect.facebook.net'],
    scriptSrcs: [],
    images: [],
  },
  {
    pageType: 'product',
    url: 'https://shop.example/products/linen-shirt',
    title: 'Linen Shirt',
    html: productHtml,
    headings: [{ level: 1, text: 'Linen Shirt' }],
    jsonLd: [
      {
        '@graph': [
          {
            '@type': 'Product',
            name: 'Linen Shirt',
            offers: { price: '68', availability: 'https://schema.org/InStock' },
          },
        ],
      },
    ],
    images: [{ alt: 'Front' }, { alt: 'Back' }, { alt: '' }, { alt: 'Detail' }, { alt: 'Model' }],
  },
];

describe('seoChecks', () => {
  it('passes a well-built store and cites the evidence', () => {
    const c = Object.fromEntries(seoChecks(pages).map((x) => [x.key, x]));
    expect(c['seo.title']?.status).toBe('pass');
    expect(c['seo.meta_description']?.status).toBe('pass');
    expect(c['seo.h1_home']?.detail).toMatch(/Linen, made to last/);
    expect(c['seo.product_schema']?.status).toBe('pass'); // found inside @graph
    expect(c['seo.canonical']?.status).toBe('pass');
    expect(c['seo.open_graph']?.status).toBe('pass');
    expect(c['seo.image_alt']?.detail).toBe('4 of 5 visible images have alt text (80%).');
    expect(c['seo.lang']?.status).toBe('pass');
  });

  it('fails what is missing and marks unreadable pages not_detectable', () => {
    const bare: CapturedPage[] = [
      {
        pageType: 'home',
        url: 'https://x/',
        title: 'Home',
        html: '<head></head>',
        headings: [
          { level: 1, text: 'a' },
          { level: 1, text: 'b' },
        ],
      },
    ];
    const c = Object.fromEntries(seoChecks(bare).map((x) => [x.key, x]));
    expect(c['seo.title']?.status).toBe('fail'); // too short
    expect(c['seo.meta_description']?.detail).toBe('No meta description found.');
    expect(c['seo.h1_home']?.detail).toBe('2 H1 headings found.');
    expect(c['seo.product_schema']?.status).toBe('not_detectable'); // no product page
    expect(c['seo.canonical']?.status).toBe('not_detectable');
  });
});

describe('detectTracking', () => {
  it('detects tags from script URLs and inline config', () => {
    const tools = Object.fromEntries(detectTracking(pages).map((t) => [t.key, t]));
    expect(tools.ga4?.detected).toBe(true);
    expect(tools.ga4?.evidence).toMatch(/G-ABC1234 on the home page/);
    expect(tools.meta?.detected).toBe(true);
    expect(tools.clarity?.detected).toBe(false);
  });

  it('reports absence as "not detected on public pages", never as a verified fact', () => {
    const s = buildSiteSignals([{ pageType: 'home', url: 'https://x/', html: '<head></head>' }]);
    const ga4 = s.analytics.checks.find((c) => c.key === 'analytics.ga4');
    expect(ga4?.status).toBe('fail');
    expect(ga4?.detail).toMatch(/not|No GA4/);
    expect(s.analytics.limitations.join(' ')).toMatch(/cookie consent/);
  });

  it('is not_detectable without captures', () => {
    expect(buildSiteSignals([]).analytics.checks[0]?.status).toBe('not_detectable');
  });
});

describe('scores and lenses', () => {
  it('signalScore is a weighted pass ratio over detectable checks', () => {
    expect(
      signalScore([
        { key: 'a', label: '', status: 'pass', detail: '', weight: 3, fix: '' },
        { key: 'b', label: '', status: 'fail', detail: '', weight: 1, fix: '' },
        { key: 'c', label: '', status: 'not_detectable', detail: '', weight: 5, fix: '' },
      ]),
    ).toBe(75);
    expect(signalScore([])).toBeNull();
  });

  it('builds the five lenses from category scores and signals', () => {
    const lenses = buildLenses(
      {
        product_page: { score: 60 },
        cart_checkout: { score: 80 },
        trust: { score: 70 },
        aov_levers: { score: null },
        navigation_discovery: { score: 90 },
        mobile_ux: { score: 50 },
        speed: { score: 41 },
      },
      buildSiteSignals(pages),
    );
    const by = Object.fromEntries(lenses.map((l) => [l.key, l.score]));
    expect(by.cro).toBe(Math.round((60 * 25 + 80 * 15 + 70 * 15) / 55));
    expect(by.ux).toBe(70);
    expect(by.performance).toBe(41);
    expect(by.analytics).toBeGreaterThan(0);
    expect(by.seo).toBe(100);
    expect(buildLenses(null, null).every((l) => l.score === null)).toBe(true);
  });

  it('withholds a lens score when fewer than half of its checks were verifiable', () => {
    const lenses = buildLenses(
      { speed: { score: 100, passed: 1, failed: 0, warning: 0, notDetectable: 2 } },
      null,
    );
    const perf = lenses.find((l) => l.key === 'performance');
    expect(perf?.score).toBeNull(); // not "100 — Strong" from one check
    expect(perf?.basis).toBe('Only 1 of 3 checks could be verified');
    const ok = buildLenses(
      { speed: { score: 50, passed: 1, failed: 1, warning: 0, notDetectable: 1 } },
      null,
    );
    expect(ok.find((l) => l.key === 'performance')?.score).toBe(50);
  });

  it('scoreVerdict bands', () => {
    expect(scoreVerdict(85).tone).toBe('good');
    expect(scoreVerdict(65).tone).toBe('warn');
    expect(scoreVerdict(40).tone).toBe('bad');
    expect(scoreVerdict(null).tone).toBe('neutral');
  });
});

describe('indexability, headings, schema completeness and tracking depth', () => {
  const base = (over: Partial<CapturedPage> = {}): CapturedPage => ({
    pageType: 'product',
    url: 'https://shop.example/products/a',
    html: '<html><head><title>A</title></head><body></body></html>',
    headings: [{ level: 1, text: 'A' }],
    ...over,
  });
  const byKey = (pages: CapturedPage[]) =>
    Object.fromEntries(seoChecks(pages).map((c) => [c.key, c]));

  it('fails noindex pages', () => {
    const c = byKey([
      base({ html: '<html><head><meta name="robots" content="noindex,follow"></head></html>' }),
    ]);
    expect(c['seo.indexable']?.status).toBe('fail');
  });
  it('flags skipped heading levels and multiple H1s', () => {
    const c = byKey([
      base({
        headings: [
          { level: 1, text: 'A' },
          { level: 1, text: 'B' },
          { level: 3, text: 'C' },
        ],
      }),
    ]);
    expect(c['seo.heading_structure']?.status).toBe('fail');
    expect(c['seo.heading_structure']?.detail).toMatch(/2 H1s/);
  });
  it('requires price and availability in Product schema', () => {
    const c = byKey([base({ jsonLd: [{ '@type': 'Product', offers: { price: '10' } }] })]);
    expect(c['seo.product_schema']?.status).toBe('fail');
    expect(c['seo.product_schema']?.detail).toMatch(/availability/);
  });
  it('fails a canonical on another domain', () => {
    const c = byKey([
      base({
        html: '<html><head><link rel="canonical" href="https://old-store.myshopify.com/products/a"></head></html>',
      }),
    ]);
    expect(c['seo.canonical']?.status).toBe('fail');
  });
  it('reports app web pixels as unknown instead of missing, and catches duplicate GA4 IDs', () => {
    const pages = [
      base({
        html:
          '<script>webPixelsConfigList:[{"id":"1","type":"APP"},{"id":"2","type":"CUSTOM"}]</script>' +
          "<script>gtag('config','G-AAAA1111');gtag('config','G-BBBB2222');</script>",
      }),
    ];
    expect(shopifyWebPixels(pages)).toEqual({ count: 2, app: 1, custom: 1 });
    const checks = Object.fromEntries(
      analyticsChecks(detectTracking(pages), 1, pages).map((c) => [c.key, c]),
    );
    expect(checks['analytics.duplicates']?.status).toBe('fail');
    expect(trackingIds(pages).ga4).toEqual(['G-AAAA1111', 'G-BBBB2222']);
  });
});
