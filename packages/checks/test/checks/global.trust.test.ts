import { describe, expect, it } from 'vitest';
import type { PageCapture } from '@storelens/shared';
import announcement from '../../src/checks/global/global.announcement_bar';
import search from '../../src/checks/global/global.search_visible';
import policies from '../../src/checks/global/global.policies_linked';
import contact from '../../src/checks/global/global.contact_reachability';
import reviews from '../../src/checks/global/global.reviews_app';
import brokenConsole from '../../src/checks/global/global.broken_console';
import tapTargets from '../../src/checks/global/global.tap_targets';
import accessibility from '../../src/checks/global/global.accessibility';
import {
  buildContext,
  captureFixture,
  cartPage,
  contextFor,
  homePage,
  productPage,
  SHOPIFY_PLATFORM,
} from '../../src/testing/index';
import { evaluate, expectEvidence } from '../helpers';

describe('global.announcement_bar', () => {
  it('passes with a free-shipping threshold and captures it as a template variable', async () => {
    const ctx = await contextFor(
      homePage({ announcementText: 'Free shipping on orders over $75' }),
      'home',
      { devices: ['mobile'] },
    );
    const res = evaluate(announcement, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
    expect(res.vars?.freeShippingThreshold).toContain('$75');
    expect(res.evidence[0]?.selector).toBeTruthy();
  });
  it('recognizes offers that start with a currency sign', async () => {
    for (const announcementText of ['£10 off your first order', '€15 off orders over €100']) {
      const ctx = await contextFor(homePage({ announcementText }), 'home', { devices: ['mobile'] });
      expect(evaluate(announcement, ctx).status, announcementText).toBe('pass');
    }
  });
  it('warns when the bar carries no offer', async () => {
    const ctx = await contextFor(homePage({ announcementText: 'Welcome to our store' }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(announcement, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toContain('Welcome to our store');
  });
  it('fails when there is no bar', async () => {
    const ctx = await contextFor(homePage({ announcementText: null }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(announcement, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
    expect(res.evidence[0]?.kind).toBe('screenshot');
  });
});

describe('global.search_visible', () => {
  it('passes with a search icon in the header', async () => {
    const ctx = await contextFor(homePage({ headerSearch: true }), 'home', { devices: ['mobile'] });
    const res = evaluate(search, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails without any search control', async () => {
    const ctx = await contextFor(homePage({ headerSearch: false }), 'home', {
      devices: ['mobile'],
    });
    expect(evaluate(search, ctx).status).toBe('fail');
  });
  it('warns when search is only in the footer', async () => {
    const ctx = await contextFor(
      homePage({
        headerSearch: false,
        bodyExtra:
          '<form action="/search" style="padding:16px"><input type="search" name="q" placeholder="Search"></form>',
      }),
      'home',
      { devices: ['mobile'] },
    );
    expect(evaluate(search, ctx).status).toBe('warning');
  });
});

describe('global.policies_linked', () => {
  it('passes with all four policy links in the footer', async () => {
    const ctx = await contextFor(homePage(), 'home', { devices: ['mobile'] });
    const res = evaluate(policies, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence).toHaveLength(4);
  });
  it('fails when shipping and returns are missing', async () => {
    const ctx = await contextFor(
      homePage({
        footerLinks: [
          { href: '/policies/privacy-policy', text: 'Privacy' },
          { href: '/pages/contact', text: 'Contact' },
        ],
      }),
      'home',
      { devices: ['mobile'] },
    );
    const res = evaluate(policies, ctx);
    expect(res.status).toBe('fail');
    expect(res.summary).toContain('shipping');
    expect(res.summary).toContain('returns');
    expectEvidence(res);
  });
  it('warns when only the contact page is missing', async () => {
    const ctx = await contextFor(
      homePage({
        footerLinks: [
          { href: '/policies/shipping-policy', text: 'Shipping' },
          { href: '/policies/refund-policy', text: 'Refunds' },
          { href: '/policies/privacy-policy', text: 'Privacy' },
        ],
        footerEmail: null,
      }),
      'home',
      { devices: ['mobile'] },
    );
    expect(evaluate(policies, ctx).status).toBe('warning');
  });
  it('recognizes custom page URLs by link text', async () => {
    const ctx = await contextFor(
      homePage({
        footerLinks: [
          { href: '/pages/delivery-info', text: 'Delivery' },
          { href: '/pages/easy-returns', text: 'Returns' },
          { href: '/pages/privacy', text: 'Privacy' },
          { href: '/pages/get-in-touch', text: 'Contact' },
        ],
      }),
      'home',
      { devices: ['mobile'] },
    );
    expect(evaluate(policies, ctx).status).toBe('pass');
  });
});

describe('global.contact_reachability', () => {
  it('passes with a mailto link', async () => {
    const ctx = await contextFor(homePage(), 'home', { devices: ['mobile'] });
    const res = evaluate(contact, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.note).toContain('hello@fixture.test');
  });
  it('passes with a chat widget only', async () => {
    const ctx = await contextFor(homePage({ footerEmail: null, chatWidget: true }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(contact, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.note).toContain('chat');
  });
  it('fails with no contact method at all', async () => {
    const ctx = await contextFor(homePage({ footerEmail: null, footerLinks: [] }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(contact, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('global.reviews_app', () => {
  it('passes when a rating widget is on the product page', async () => {
    const ctx = await contextFor(productPage({ ratingNearTitle: true }), 'product', {
      devices: ['mobile'],
    });
    expect(evaluate(reviews, ctx).status).toBe('pass');
  });
  it('passes on AggregateRating JSON-LD', async () => {
    const ld =
      '<script type="application/ld+json">{"@type":"Product","aggregateRating":{"@type":"AggregateRating","ratingValue":"4.7","reviewCount":"12"}}</script>';
    const ctx = await contextFor(productPage({ head: ld }), 'product', { devices: ['mobile'] });
    expect(evaluate(reviews, ctx).status).toBe('pass');
  });
  it('warns when a reviews app script loads but no widget renders', async () => {
    const pdp = await captureFixture(productPage(), {
      pageType: 'product',
      device: 'mobile',
      scriptUrls: ['https://cdn.judge.me/widget.js'],
    });
    const ctx = buildContext([pdp], {
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [
          { name: 'Judge.me', category: 'reviews', matchedOn: 'https://cdn.judge.me/widget.js' },
        ],
      },
    });
    const res = evaluate(reviews, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toContain('installed');
  });
  it('fails when nothing review-related exists', async () => {
    const ctx = await contextFor(productPage(), 'product', { devices: ['mobile'] });
    const res = evaluate(reviews, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('global.broken_console', () => {
  function withErrors(c: PageCapture, errors: PageCapture['consoleErrors']): PageCapture {
    return { ...c, consoleErrors: errors };
  }
  it('passes with no errors', async () => {
    const pdp = await captureFixture(productPage(), { pageType: 'product', device: 'mobile' });
    expect(evaluate(brokenConsole, buildContext([pdp])).status).toBe('pass');
  });
  it('ignores known noise, fails on store errors, warns on many third-party errors', async () => {
    const pdp = await captureFixture(productPage(), { pageType: 'product', device: 'mobile' });
    const noise = evaluate(
      brokenConsole,
      buildContext([
        withErrors(pdp, [
          { message: 'Failed to load resource: favicon.ico 404', thirdParty: false },
        ]),
      ]),
    );
    expect(noise.status).toBe('pass');

    const fp = evaluate(
      brokenConsole,
      buildContext([
        withErrors(pdp, [
          {
            message: "TypeError: Cannot read properties of null (reading 'addEventListener')",
            source: 'https://fixture.test/theme.js',
            thirdParty: false,
          },
        ]),
      ]),
    );
    expect(fp.status).toBe('fail');
    expectEvidence(fp);

    const tp = evaluate(
      brokenConsole,
      buildContext([
        withErrors(pdp, [
          {
            message: 'Uncaught ReferenceError: x',
            source: 'https://app1.example.com/a.js',
            thirdParty: true,
          },
          {
            message: 'Uncaught ReferenceError: y',
            source: 'https://app2.example.com/b.js',
            thirdParty: true,
          },
          {
            message: 'Uncaught ReferenceError: z',
            source: 'https://app3.example.com/c.js',
            thirdParty: true,
          },
        ]),
      ]),
    );
    expect(tp.status).toBe('warning');
  });
});

describe('global.tap_targets', () => {
  it('passes when header icons and the add-to-cart button are ≥ 44px', async () => {
    const pdp = await captureFixture(productPage(), { pageType: 'product', device: 'mobile' });
    const res = evaluate(tapTargets, buildContext([pdp]));
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.metric?.value).toBeGreaterThan(0);
  });
  it('fails when the add-to-cart button is tiny', async () => {
    const html = productPage({
      head: '<style>.product-form__submit{min-height:0!important;height:28px!important;padding:0 8px!important;font-size:12px!important}</style>',
    });
    const pdp = await captureFixture(html, { pageType: 'product', device: 'mobile' });
    const res = evaluate(tapTargets, buildContext([pdp]));
    expect(res.status).toBe('fail');
    expect(res.evidence.some((e) => /add-to-cart/.test(e.note))).toBe(true);
  });
  it('checks checkout and quantity controls on the cart page', async () => {
    const html = cartPage({
      head: '<style>.cart-item__quantity input{height:24px!important;width:30px!important}</style>',
    });
    const cart = await captureFixture(html, { pageType: 'cart', device: 'mobile' });
    const res = evaluate(tapTargets, buildContext([cart]));
    expect(['warning', 'fail']).toContain(res.status);
    expect(res.evidence.some((e) => /quantity/.test(e.note))).toBe(true);
  });
});

describe('real-store footer patterns', () => {
  const home = (footer: string) =>
    `<html><head><title>S</title></head><body><header><a href="/">Store</a></header><main><h1>Hi</h1></main><footer>${footer}</footer></body></html>`;
  it('accepts help-centre, FAQ and returns-portal policy links', async () => {
    const page = await captureFixture(
      home(
        '<a href="/help/faqs/shipping-policy">Shipping</a><a href="https://returns.store.example/">Returns &amp; Exchanges</a><a href="/pages/privacy">Privacy Policy</a><a href="/help/contact-us">Contact Us</a>',
      ),
      { pageType: 'home', device: 'mobile' },
    );
    expect(evaluate(policies, buildContext([page])).status).toBe('pass');
  });
  it('does not count promo copy linking to a collection as a shipping policy', async () => {
    const page = await captureFixture(
      home('<a href="/collections/all">Free shipping</a><a href="/pages/contact">Contact</a>'),
      { pageType: 'home', device: 'mobile' },
    );
    const res = evaluate(policies, buildContext([page]));
    expect(res.summary).toMatch(/shipping/i);
  });
  it('counts an email link inside a collapsed mobile footer accordion', async () => {
    const page = await captureFixture(
      home(
        '<details><summary>Help</summary><a href="mailto:help@store.example">Email us</a></details>',
      ),
      { pageType: 'home', device: 'mobile' },
    );
    expect(evaluate(contact, buildContext([page])).status).toBe('pass');
  });
  it('warns (not fails) when only a contact page is linked', async () => {
    const page = await captureFixture(home('<a href="/pages/contact">Contact us</a>'), {
      pageType: 'home',
      device: 'mobile',
    });
    expect(evaluate(contact, buildContext([page])).status).toBe('warning');
  });
});

describe('global.accessibility', () => {
  const withA11y = async (a11y: PageCapture['a11y']) => {
    const page = await captureFixture(
      '<html><body><main><button class="icon-cart"></button><p>Hello</p></main></body></html>',
      { pageType: 'home', device: 'mobile' },
    );
    return buildContext([{ ...page, ...(a11y ? { a11y } : {}) }]);
  };
  const v = (impact: 'minor' | 'serious', nodes = 2) => ({
    id: impact === 'serious' ? 'color-contrast' : 'region',
    impact,
    help:
      impact === 'serious'
        ? 'Elements must have sufficient color contrast'
        : 'Content should be in landmarks',
    helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
    nodes,
    targets: ['.icon-cart'],
  });

  it('is not verifiable when the scan did not run', async () => {
    expect(evaluate(accessibility, await withA11y(undefined)).status).toBe('not_detectable');
  });
  it('passes when the scan found nothing', async () => {
    expect(evaluate(accessibility, await withA11y({ violations: [], passes: 30 })).status).toBe(
      'pass',
    );
  });
  it('fails on serious issues and points at the element', async () => {
    const res = evaluate(
      accessibility,
      await withA11y({ violations: [v('serious', 4)], passes: 20 }),
    );
    expect(res.status).toBe('fail');
    expect(res.summary).toMatch(/1 serious/);
    expect(res.evidence[0]?.note).toMatch(/contrast/);
  });
  it('only warns on minor issues', async () => {
    expect(
      evaluate(accessibility, await withA11y({ violations: [v('minor')], passes: 20 })).status,
    ).toBe('warning');
  });
});
