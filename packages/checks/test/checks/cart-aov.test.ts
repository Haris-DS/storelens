import { describe, expect, it } from 'vitest';
import cartType from '../../src/checks/cart/cart.type';
import freeShippingBar from '../../src/checks/cart/cart.free_shipping_bar';
import cartUpsell from '../../src/checks/cart/cart.upsell';
import expressCheckout from '../../src/checks/cart/cart.express_checkout';
import totalsClarity from '../../src/checks/cart/cart.totals_clarity';
import discountField from '../../src/checks/cart/cart.discount_field_placement';
import freeShippingThreshold from '../../src/checks/aov/aov.free_shipping_threshold';
import postPurchase from '../../src/checks/aov/aov.post_purchase_upsell';
import giftOptions from '../../src/checks/aov/aov.gift_options';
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

const mobile = { devices: ['mobile'] as const };

describe('cart.type', () => {
  it('passes when a drawer opened on add', async () => {
    const drawer = await captureFixture(cartPage({ asDrawer: true }), {
      pageType: 'cart_drawer',
      device: 'mobile',
      drawerOpened: true,
    });
    const res = evaluate(cartType, buildContext([drawer]));
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails when adding did not open a drawer', async () => {
    const pdp = await captureFixture(productPage(), { pageType: 'product', device: 'mobile' });
    const drawer = await captureFixture(cartPage(), {
      pageType: 'cart_drawer',
      device: 'mobile',
      drawerOpened: false,
    });
    const res = evaluate(cartType, buildContext([pdp, drawer]));
    expect(res.status).toBe('fail');
  });
  it('is not verifiable with only a cart page (add to cart was never clicked)', async () => {
    const cart = await captureFixture(cartPage(), { pageType: 'cart', device: 'mobile' });
    expect(evaluate(cartType, buildContext([cart])).status).toBe('not_detectable');
  });
  it('is not verifiable when the click did not add the product (no drawer proves nothing)', async () => {
    const drawer = await captureFixture(cartPage(), {
      pageType: 'cart_drawer',
      device: 'mobile',
      drawerOpened: false,
      cart: { itemCount: 0, totalPrice: 0, currency: 'USD', items: [] },
    });
    const res = evaluate(cartType, buildContext([drawer]));
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toContain('was not added');
  });
});

describe('cart.free_shipping_bar', () => {
  it('passes with a progress message', async () => {
    const ctx = await contextFor(cartPage({ freeShippingBar: true }), 'cart', { ...mobile });
    const res = evaluate(freeShippingBar, ctx);
    expect(res.status).toBe('pass');
    expect(res.vars?.freeShippingThreshold).toBeDefined();
  });
  it('fails without', async () => {
    const ctx = await contextFor(cartPage(), 'cart', { ...mobile });
    const res = evaluate(freeShippingBar, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
  it('passes when the store ships free on all orders', async () => {
    const cart = await captureFixture(
      cartPage({ announcementText: 'Free shipping on all orders' }),
      { pageType: 'cart', device: 'mobile' },
    );
    const home = await captureFixture(
      homePage({ announcementText: 'Free shipping on all orders' }),
      { pageType: 'home', device: 'mobile' },
    );
    const res = evaluate(freeShippingBar, buildContext([cart, home]));
    expect(res.status).toBe('pass');
    expect(res.summary).toContain('all orders');
  });
});

describe('cart.upsell', () => {
  it('passes with cart recommendations', async () => {
    const ctx = await contextFor(cartPage({ upsell: true }), 'cart', { ...mobile });
    const res = evaluate(cartUpsell, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toContain('1 products');
  });
  it('fails without', async () => {
    const ctx = await contextFor(cartPage(), 'cart', { ...mobile });
    expect(evaluate(cartUpsell, ctx).status).toBe('fail');
  });
  it('warns when an upsell app is installed but nothing shows', async () => {
    const ctx = await contextFor(cartPage(), 'cart', {
      ...mobile,
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [{ name: 'Rebuy', category: 'upsell_cross_sell', matchedOn: 'x' }],
      },
    });
    expect(evaluate(cartUpsell, ctx).status).toBe('warning');
  });
});

describe('cart.express_checkout', () => {
  it('passes with dynamic checkout buttons', async () => {
    const ctx = await contextFor(cartPage({ expressCheckout: true }), 'cart', { ...mobile });
    expect(evaluate(expressCheckout, ctx).status).toBe('pass');
  });
  it('fails without', async () => {
    const ctx = await contextFor(cartPage(), 'cart', { ...mobile });
    const res = evaluate(expressCheckout, ctx);
    expect(res.status).toBe('fail');
    expect(res.evidence[0]?.note).toContain('Checkout button');
  });
});

describe('cart drawer scope (no false passes from the product page)', () => {
  it('ignores page elements outside the drawer scope', async () => {
    // The page has dynamic-checkout buttons, but the drawer scope is empty (no drawer opened):
    // the drawer must not pass on product-page content.
    const drawer = await captureFixture(cartPage({ expressCheckout: true }), {
      pageType: 'cart_drawer',
      device: 'mobile',
      drawerOpened: false,
    });
    const scoped = { ...drawer, scope: { idx: [], text: '' } };
    const res = evaluate(expressCheckout, buildContext([scoped]));
    expect(res.status).not.toBe('pass');
  });
  it('still finds elements inside the drawer scope', async () => {
    const drawer = await captureFixture(cartPage({ expressCheckout: true }), {
      pageType: 'cart_drawer',
      device: 'mobile',
      drawerOpened: true,
    });
    const scoped = {
      ...drawer,
      scope: { idx: drawer.dom.elements.map((e) => e.idx), text: drawer.dom.bodyText },
    };
    expect(evaluate(expressCheckout, buildContext([scoped])).status).toBe('pass');
  });
});

describe('cart.totals_clarity', () => {
  it('passes with a specific shipping/tax note', async () => {
    const ctx = await contextFor(
      cartPage({ totalsNote: 'Free shipping over $75 · Taxes calculated at checkout' }),
      'cart',
      { ...mobile },
    );
    expect(evaluate(totalsClarity, ctx).status).toBe('pass');
  });
  it('warns on the generic default note', async () => {
    const ctx = await contextFor(
      cartPage({ totalsNote: 'Taxes and shipping calculated at checkout' }),
      'cart',
      { ...mobile },
    );
    const res = evaluate(totalsClarity, ctx);
    expect(res.status).toBe('warning');
    expect(res.impact).toBe(2);
  });
  it("finds the note in Dawn's cart-footer section (#main-cart-footer is not site chrome)", async () => {
    const generic = await contextFor(
      cartPage({ totalsNote: 'Taxes and shipping calculated at checkout', dawnSections: true }),
      'cart',
      { ...mobile },
    );
    const res = evaluate(totalsClarity, generic);
    expect(res.status).toBe('warning');
    expect(res.evidence[0]?.text).toBe('Taxes and shipping calculated at checkout');
    const specific = await contextFor(
      cartPage({
        totalsNote: 'Free shipping over $75 · Taxes calculated at checkout',
        dawnSections: true,
      }),
      'cart',
      { ...mobile },
    );
    expect(evaluate(totalsClarity, specific).status).toBe('pass');
  });
  it('still fails without a note in the Dawn layout', async () => {
    const ctx = await contextFor(cartPage({ dawnSections: true }), 'cart', { ...mobile });
    expect(evaluate(totalsClarity, ctx).status).toBe('fail');
  });
  it('fails without any note', async () => {
    const ctx = await contextFor(cartPage(), 'cart', { ...mobile });
    const res = evaluate(totalsClarity, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('PageView.inChrome', () => {
  it('treats page-template sections as content and still recognises site chrome', async () => {
    const ctx = await contextFor(
      cartPage({ totalsNote: 'Taxes and shipping calculated at checkout', dawnSections: true }),
      'cart',
      { ...mobile },
    );
    const page = ctx.page('cart', 'mobile');
    if (!page) throw new Error('no cart page');
    const byText = (t: string) => {
      const el = page.elements.find((e) => e.text === t);
      if (!el) throw new Error(`no element with text ${t}`);
      return el;
    };
    // Inside #shopify-section-template--1__cart-footer > #main-cart-footer: page content.
    expect(page.inChrome(byText('Taxes and shipping calculated at checkout'))).toBe(false);
    // The announcement bar is recognised by its id and classes only; the footer by its tag.
    expect(page.inChrome(byText('Free shipping on orders over $50'))).toBe(true);
    expect(page.inChrome(byText('© 2026 Fixture Store'))).toBe(true);
  });
});

describe('cart.discount_field_placement', () => {
  it('passes with no field', async () => {
    const ctx = await contextFor(cartPage({ discountField: 'none' }), 'cart', { ...mobile });
    expect(evaluate(discountField, ctx).status).toBe('pass');
  });
  it('passes with a collapsed field', async () => {
    const ctx = await contextFor(cartPage({ discountField: 'collapsed' }), 'cart', { ...mobile });
    const res = evaluate(discountField, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toContain('collapsed');
  });
  it('fails with an open field above checkout', async () => {
    const ctx = await contextFor(cartPage({ discountField: 'prominent' }), 'cart', { ...mobile });
    const res = evaluate(discountField, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('aov.free_shipping_threshold', () => {
  it('passes when a threshold is communicated anywhere', async () => {
    const ctx = await contextFor(
      homePage({ announcementText: 'Free shipping on orders over $75' }),
      'home',
      { ...mobile },
    );
    const res = evaluate(freeShippingThreshold, ctx);
    expect(res.status).toBe('pass');
    expect(res.vars?.freeShippingThreshold).toContain('75');
  });
  it('warns on unconditional free shipping', async () => {
    const ctx = await contextFor(
      homePage({ announcementText: 'Free shipping on all orders' }),
      'home',
      { ...mobile },
    );
    const res = evaluate(freeShippingThreshold, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toContain('Unconditional');
  });
  it('warns on vague free shipping and fails when absent', async () => {
    const vague = await contextFor(
      homePage({ announcementText: 'Free shipping available' }),
      'home',
      { ...mobile },
    );
    expect(evaluate(freeShippingThreshold, vague).status).toBe('warning');
    const none = await contextFor(
      homePage({ announcementText: 'New arrivals just landed' }),
      'home',
      { ...mobile },
    );
    const res = evaluate(freeShippingThreshold, none);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('aov.post_purchase_upsell', () => {
  it('passes when a post-purchase app is detected', async () => {
    const ctx = await contextFor(homePage(), 'home', {
      ...mobile,
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [
          {
            name: 'ReConvert',
            category: 'post_purchase',
            matchedOn: 'https://cdn.reconvert.io/x.js',
          },
        ],
      },
    });
    expect(evaluate(postPurchase, ctx).status).toBe('pass');
  });
  it('passes on a matching script even without the app map', async () => {
    const home = await captureFixture(homePage(), {
      pageType: 'home',
      device: 'mobile',
      scriptUrls: ['https://app.aftersell.com/loader.js'],
    });
    expect(evaluate(postPurchase, buildContext([home])).status).toBe('pass');
  });
  it('fails with lowered confidence otherwise', async () => {
    const ctx = await contextFor(homePage(), 'home', { ...mobile });
    const res = evaluate(postPurchase, ctx);
    expect(res.status).toBe('fail');
    expect(res.confidence).toBe(0.6);
  });
});

describe('aov.gift_options', () => {
  it('passes with a gift wrap checkbox on the product page', async () => {
    const ctx = await contextFor(productPage({ giftOption: true }), 'product', { ...mobile });
    expect(evaluate(giftOptions, ctx).status).toBe('pass');
  });
  it('fails for a giftable catalog without options', async () => {
    const ctx = await contextFor(productPage({ title: 'Scented Soy Candle Gift Set' }), 'product', {
      ...mobile,
      product: {
        id: 1,
        handle: 'candle',
        title: 'Scented Soy Candle Gift Set',
        price: 2900,
        compareAtPrice: null,
        available: true,
        imageCount: 4,
        mediaTypes: [],
        hasVideo: false,
        options: [],
        variantCount: 1,
        unavailableVariantCount: 0,
        descriptionHtmlLength: 10,
        descriptionText: 'x',
        tags: ['gift'],
      },
    });
    const res = evaluate(giftOptions, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
  it('softly warns for non-giftable catalogs', async () => {
    const ctx = await contextFor(productPage({ title: 'Industrial Drill Bit Set' }), 'product', {
      ...mobile,
      product: {
        id: 1,
        handle: 'drill',
        title: 'Industrial Drill Bit Set',
        price: 2900,
        compareAtPrice: null,
        available: true,
        imageCount: 4,
        mediaTypes: [],
        hasVideo: false,
        options: [],
        variantCount: 1,
        unavailableVariantCount: 0,
        descriptionHtmlLength: 10,
        descriptionText: 'x',
        tags: [],
      },
    });
    const res = evaluate(giftOptions, ctx);
    expect(res.status).toBe('warning');
    expect(res.impact).toBe(1);
  });
});
