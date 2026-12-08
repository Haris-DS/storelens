import { beforeAll, describe, expect, it } from 'vitest';
import type { PageCapture } from '@storelens/shared';
import {
  ALL_CHECKS,
  classifyUnusablePage,
  emptyCartReason,
  runDeterministicChecks,
  unusablePageReason,
  type EvaluatedFinding,
} from '../src/index';
import {
  buildContext,
  captureFixture,
  cartPage,
  GENERIC_PLATFORM,
  homePage,
  productPage,
  storeChrome,
} from '../src/testing/index';

/** Real-world interstitials, trimmed. */
const CLOUDFLARE_CHALLENGE =
  '<html><head><title>Just a moment...</title></head><body><div class="main-wrapper"><h1>store.test</h1><p>Verify you are human by completing the action below.</p><p>store.test needs to review the security of your connection before proceeding.</p></div><div class="footer">Ray ID: 8f1d2c3b4a5e6f70 · Performance &amp; security by Cloudflare</div></body></html>';
const CLOUDFLARE_BLOCK =
  '<html><head><title>Attention Required! | Cloudflare</title></head><body><h1>Sorry, you have been blocked</h1><h2>You are unable to access store.test</h2></body></html>';
const SHOPIFY_PASSWORD =
  '<html><head><title>Fixture Store</title></head><body class="template-password"><h1>Opening soon</h1><form method="post" action="/password" id="login_form"><label for="Password">Enter store using password</label><input type="password" name="password" id="Password"><button type="submit">Enter</button></form><p>Powered by Shopify</p></body></html>';
const ACCESS_DENIED =
  '<html><head><title>Access Denied</title></head><body><h1>Access Denied</h1><p>You don\'t have permission to access "http://store.test/products/hoodie" on this server.</p><p>Reference #18.6f2c1702.1733650000.1a2b3c4d</p></body></html>';

const shot = (html: string, pageType: PageCapture['pageType'] = 'product') =>
  captureFixture(html, { pageType, device: 'mobile' });

let product: PageCapture;
let home: PageCapture;
beforeAll(async () => {
  [product, home] = await Promise.all([
    shot(productPage({ stickyAtc: true })),
    shot(homePage(), 'home'),
  ]);
});

describe('classifyUnusablePage', () => {
  it('recognizes bot checks, password pages and "Access denied" pages', async () => {
    const challenge = { ...(await shot(CLOUDFLARE_CHALLENGE)), httpStatus: 403 };
    expect(classifyUnusablePage(challenge)?.kind).toBe('bot_check');
    expect(unusablePageReason(challenge)).toBe(
      'The product page showed a bot check (“Just a moment...”) instead of the store, so this could not be checked.',
    );

    const block = { ...(await shot(CLOUDFLARE_BLOCK, 'home')), httpStatus: 403 };
    expect(classifyUnusablePage(block)?.kind).toBe('bot_check');

    // Redirected to /password, and the same page served in place.
    const password = await shot(SHOPIFY_PASSWORD, 'home');
    expect(
      classifyUnusablePage({ ...password, finalUrl: 'https://fixture.test/password' })?.kind,
    ).toBe('password_page');
    expect(unusablePageReason(password)).toContain('password-protected');

    const denied = { ...(await shot(ACCESS_DENIED)), httpStatus: 403 };
    expect(classifyUnusablePage(denied)?.kind).toBe('access_denied');
    expect(unusablePageReason(denied)).toContain('Access denied');
  });

  it('recognizes HTTP errors and "page not found" pages served with 200', () => {
    expect(unusablePageReason({ ...product, httpStatus: 404 })).toBe(
      'The product page returned an error (HTTP 404) when we loaded it, so this could not be checked.',
    );
    expect(classifyUnusablePage({ ...home, httpStatus: 503 })?.kind).toBe('error_page');
    const soft404 = {
      ...product,
      dom: { ...product.dom, title: 'Page not found – Fixture Store' },
    };
    expect(classifyUnusablePage(soft404)?.kind).toBe('error_page');
  });

  it('leaves real store pages alone', () => {
    expect(unusablePageReason(product)).toBeNull();
    expect(unusablePageReason(home)).toBeNull();
    expect(unusablePageReason({ ...product, httpStatus: null })).toBeNull();
    for (const title of [
      '404 Sneakers – Fixture Store',
      'Forbidden Fruit Hoodie',
      'Not Found Vintage',
    ]) {
      expect(unusablePageReason({ ...product, dom: { ...product.dom, title } }), title).toBeNull();
    }
  });
});

describe('emptyCartReason', () => {
  it('uses the cart contents first, then whether we added a product, then the page text', async () => {
    const filled = await shot(cartPage(), 'cart');
    const empty = await shot(
      storeChrome(
        '<h1>Your cart</h1><p class="cart__empty-text">Your cart is empty</p><a href="/collections/all">Continue shopping</a>',
      ),
      'cart',
    );
    const state = (itemCount: number) => ({ itemCount, totalPrice: 0, currency: 'USD', items: [] });

    expect(emptyCartReason({ ...filled, cart: state(0) })).toContain('was empty');
    expect(emptyCartReason({ ...empty, cart: state(1) })).toBeNull();
    expect(emptyCartReason({ ...filled, addedToCart: false })).toContain('only add a product');
    expect(emptyCartReason(empty)).toContain('your cart is empty');
    expect(emptyCartReason(filled)).toBeNull();
    expect(emptyCartReason(product)).toBeNull();
  });
});

describe('runDeterministicChecks gate', () => {
  const byId = (findings: EvaluatedFinding[], id: string) =>
    findings.find((f) => f.check.id === id);

  it('reports checks of a bot-checked page as not verifiable, with the reason', async () => {
    const challenge = { ...(await shot(CLOUDFLARE_CHALLENGE)), httpStatus: 403 };
    const ctx = buildContext([home, { ...challenge, device: 'desktop' as const }, challenge]);
    expect(ctx.pagesOf('product')).toEqual([]);
    expect(ctx.excludedPages).toHaveLength(2);

    const { findings, deferred } = runDeterministicChecks(ALL_CHECKS, ctx);
    const productChecks = findings.filter((f) => f.check.pageType === 'product');
    expect(productChecks.length).toBeGreaterThan(10);
    for (const f of productChecks) {
      expect(f.status, f.check.id).toBe('not_detectable');
      expect(f.summary).toContain('bot check');
    }
    expect(deferred.map((c) => c.id)).not.toContain('pdp.description_structure');
    // The homepage was fine, so its checks still ran.
    expect(byId(findings, 'home.primary_cta')?.summary ?? '').not.toContain('bot check');
  });

  it('reports a pasted page that errored instead of skipping its checks', async () => {
    const landing = { ...(await shot(productPage(), 'landing')), httpStatus: 404 };
    const { findings } = runDeterministicChecks(ALL_CHECKS, buildContext([home, landing]));
    const landingChecks = findings.filter((f) => f.check.pageType === 'landing');
    expect(landingChecks.length).toBeGreaterThan(0);
    for (const f of landingChecks) {
      expect(f.status).toBe('not_detectable');
      expect(f.summary).toContain('HTTP 404');
    }
  });

  it('never judges an empty cart: cart checks are not verifiable, other checks still see it', async () => {
    const cart = await captureFixture(cartPage(), {
      pageType: 'cart',
      device: 'mobile',
      cart: { itemCount: 0, totalPrice: 0, currency: 'USD', items: [] },
    });
    const ctx = buildContext([home, product, cart]);
    const { findings } = runDeterministicChecks(ALL_CHECKS, ctx);
    for (const id of ['cart.express_checkout', 'cart.upsell', 'cart.free_shipping_bar']) {
      expect(byId(findings, id)?.status, id).toBe('not_detectable');
      expect(byId(findings, id)?.summary, id).toContain('cart was empty');
    }
    expect(ctx.pagesOf('cart')).toHaveLength(1); // store-wide checks keep it
  });

  it('never judges the empty cart of a store where we cannot add products', async () => {
    const cart = { ...(await shot(cartPage(), 'cart')), addedToCart: false };
    const { findings } = runDeterministicChecks(
      ALL_CHECKS,
      buildContext([home, product, cart], { platform: GENERIC_PLATFORM }),
    );
    for (const id of ['cart.upsell', 'cart.totals_clarity', 'cart.discount_field_placement']) {
      expect(byId(findings, id)?.status, id).toBe('not_detectable');
      expect(byId(findings, id)?.summary, id).toContain('only add a product');
    }
  });

  it('judges a filled cart as before, and a filled drawer when the cart page is empty', async () => {
    const filled = await captureFixture(cartPage(), {
      pageType: 'cart',
      device: 'mobile',
      cart: { itemCount: 1, totalPrice: 4900, currency: 'USD', items: [] },
    });
    const run = (pages: PageCapture[]) =>
      runDeterministicChecks(ALL_CHECKS, buildContext([home, product, ...pages])).findings;
    expect(byId(run([filled]), 'cart.express_checkout')?.status).toBe('fail');

    const drawer = await captureFixture(cartPage({ asDrawer: true, expressCheckout: true }), {
      pageType: 'cart_drawer',
      device: 'mobile',
      drawerOpened: true,
      cart: { itemCount: 1, totalPrice: 4900, currency: 'USD', items: [] },
    });
    const emptyPage = { ...filled, cart: { ...filled.cart!, itemCount: 0 } };
    expect(byId(run([drawer, emptyPage]), 'cart.express_checkout')?.status).toBe('pass');
  });

  it('does not fail cart checks on the "no drawer opened" record alone', async () => {
    const marker: PageCapture = {
      ...product,
      pageType: 'cart_drawer',
      drawerOpened: false,
      scope: { idx: [], text: '' },
    };
    const { findings } = runDeterministicChecks(ALL_CHECKS, buildContext([home, product, marker]));
    expect(byId(findings, 'cart.express_checkout')?.status).toBe('not_detectable');
    // cart.type still reads the record (a drawer theme would have opened one).
    expect(byId(findings, 'cart.type')?.status).toBe('fail');
  });
});
