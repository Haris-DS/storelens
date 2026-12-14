import { describe, expect, it } from 'vitest';
import atcAboveFold from '../../src/checks/pdp/pdp.atc_above_fold_mobile';
import bundle from '../../src/checks/pdp/pdp.bundle_or_volume_discount';
import deliveryEstimate from '../../src/checks/pdp/pdp.delivery_estimate';
import expressPayments from '../../src/checks/pdp/pdp.express_payments';
import overlayBlocksBuy from '../../src/checks/pdp/pdp.overlay_blocks_buy';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import shippingReturns from '../../src/checks/pdp/pdp.shipping_returns_near_atc';
import stickyAtc from '../../src/checks/pdp/pdp.sticky_atc';
import trustBadges from '../../src/checks/pdp/pdp.trust_badges';
import tapTargets from '../../src/checks/global/global.tap_targets';
import {
  buildContext,
  builderProductPage,
  captureFixture,
  contextFor,
  productPage,
  SHOPIFY_PLATFORM,
} from '../../src/testing/index';
import type { CheckContext } from '../../src/index';
import { findAddToCartButtons, pageProductId, primaryAddToCart } from '../../src/lib/shopify';
import { evaluate, expectEvidence } from '../helpers';

/*
 * Regression tests for three product-page findings that were wrong on a real store built with a
 * page builder on an older theme. `builderProductPage()` is a sanitized reconstruction of that
 * page: the same DOM relationships, mobile coordinates and wording, with invented names.
 *
 * - The purchase control is a link standing in for the theme's hidden submit button, inside the
 *   page product's own /cart/add form, about 1.5 screens down.
 * - Pack-size cards for other products (single, 6-pack, 3-pack) sit about 9 screens down, each
 *   with its own form; the single bottle's card has a visible "SUBSCRIBE NOW" submit button.
 * - Near the purchase control the only delivery wording is a subscription schedule ("Delivery
 *   every 30 Days"); a shipping policy with dispatch timing is in the DOM but hidden.
 */

const mobile = { devices: ['mobile'] as const };

function mobilePage(ctx: CheckContext) {
  const page = ctx.page('product', 'mobile');
  if (!page) throw new Error('no product page');
  return page;
}

describe('purchase control on a page-builder product page', () => {
  it('finds the link standing in for the hidden submit button, not another product’s button', async () => {
    const ctx = await contextFor(builderProductPage(), 'product', { ...mobile });
    const page = mobilePage(ctx);
    const atc = primaryAddToCart(page);
    expect(atc?.tag).toBe('a');
    expect(atc?.text).toBe('SUBSCRIBE NOW');
    expect(atc?.classes).toContain('addToCart');
    // Neither the single-bottle card's button (another product) nor the newsletter button.
    const labels = findAddToCartButtons(page).map((b) => `${b.tag}:${b.text}`);
    expect(labels).toEqual(['a:SUBSCRIBE NOW']);
  });

  it('measures the fold from the real control and cites it', async () => {
    const ctx = await contextFor(builderProductPage(), 'product', { ...mobile });
    const page = mobilePage(ctx);
    const atc = primaryAddToCart(page);
    if (!atc) throw new Error('no purchase control');
    const below = atc.box.y + atc.box.h - page.viewport.height;
    expect(below).toBeGreaterThan(page.viewport.height * 0.4);
    expect(below).toBeLessThan(page.viewport.height);

    const res = evaluate(atcAboveFold, ctx);
    expect(res.status).toBe('fail');
    expect(res.evidence[0]?.text).toBe('SUBSCRIBE NOW');
    expect(res.evidence[0]?.crop?.y).toBeLessThan(atc.box.y);
    expect(res.evidence[0]?.note).toContain(`${below}px below`);
    expect(res.summary).toMatch(/0\.5 screens below the fold/);
    expectEvidence(res);
  });

  it('accepts a real subscription submit button as the purchase control', async () => {
    const ctx = await contextFor(
      builderProductPage({
        purchaseControl: 'button',
        buttonLabel: 'Subscribe now',
        galleryHeight: 120,
      }),
      'product',
      { ...mobile },
    );
    expect(primaryAddToCart(mobilePage(ctx))?.text).toBe('Subscribe now');
    const res = evaluate(atcAboveFold, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.text).toBe('Subscribe now');
  });

  it('ignores a sticky duplicate of the purchase button', async () => {
    const ctx = await contextFor(builderProductPage({ stickyBar: true }), 'product', { ...mobile });
    const atc = primaryAddToCart(mobilePage(ctx));
    expect(atc?.tag).toBe('a');
    expect(atc?.fixedAncestor).toBeFalsy();
    expect(evaluate(atcAboveFold, ctx).status).toBe('fail');
  });

  it('is not detectable when the product form’s control was not captured', async () => {
    // The capture ran before the builder's script showed the button. Another product's card
    // further down still has a visible "SUBSCRIBE NOW"; judging that would be wrong.
    const ctx = await contextFor(builderProductPage({ purchaseControl: 'hidden' }), 'product', {
      ...mobile,
    });
    expect(primaryAddToCart(mobilePage(ctx))).toBeUndefined();
    const res = evaluate(atcAboveFold, ctx);
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toMatch(/product form/i);
  });

  it('still finds the stand-in in an older capture without product ids', async () => {
    const capture = await captureFixture(builderProductPage(), {
      pageType: 'product',
      device: 'mobile',
    });
    delete capture.product;
    delete capture.dom.shopify;
    const ctx = buildContext([capture]);
    expect(primaryAddToCart(mobilePage(ctx))?.text).toBe('SUBSCRIBE NOW');
    expect(evaluate(atcAboveFold, ctx).summary).toMatch(/0\.5 screens below the fold/);
  });

  it('does not measure another product’s button when the page’s own purchase form is missing', async () => {
    // The page sells product 3001, but no form for it was captured. The only visible submit
    // button is in the single bottle's card, whose form says it adds product 3101.
    const ctx = await contextFor(builderProductPage({ purchaseControl: 'absent' }), 'product', {
      ...mobile,
    });
    const page = mobilePage(ctx);
    expect(pageProductId(page)).toBe('3001');
    const other = page.elements.find(
      (e) => e.visible && e.tag === 'button' && e.text === 'SUBSCRIBE NOW',
    );
    expect(other).toBeDefined();
    expect(findAddToCartButtons(page)).toEqual([]);
    expect(primaryAddToCart(page)).toBeUndefined();

    const res = evaluate(atcAboveFold, ctx);
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toMatch(/another product/i);
    expect(res.summary).toMatch(/not measured/i);
    expect(res.summary).not.toMatch(/screens below the fold/);
  });

  it('keeps the earlier behaviour for an older capture without product ids', async () => {
    // Without the page's product id the forms cannot be told apart, so the visible submit
    // button is measured, as before this change.
    const capture = await captureFixture(builderProductPage({ purchaseControl: 'absent' }), {
      pageType: 'product',
      device: 'mobile',
    });
    delete capture.product;
    delete capture.dom.shopify;
    const ctx = buildContext([capture]);
    expect(primaryAddToCart(mobilePage(ctx))?.tag).toBe('button');
    expect(evaluate(atcAboveFold, ctx).status).toBe('fail');
  });
});

describe('checks that use the purchase control, when the page’s own form is missing', () => {
  const dependents = [
    expressPayments,
    overlayBlocksBuy,
    priceClarity,
    stickyAtc,
    trustBadges,
    shippingReturns,
    tapTargets,
  ];

  it.each(dependents.map((c) => [c.id, c] as const))(
    '%s does not cite another product’s button as the purchase button',
    async (_id, check) => {
      const ctx = await contextFor(builderProductPage({ purchaseControl: 'absent' }), 'product', {
        ...mobile,
      });
      const page = mobilePage(ctx);
      const other = page.elements.find(
        (e) => e.visible && e.tag === 'button' && e.text === 'SUBSCRIBE NOW',
      );
      if (!other) throw new Error('fixture changed');
      const otherSelector = page.evidenceFor(other, 'x').selector;
      const res = evaluate(check, ctx);
      expect(res.evidence.map((e) => e.selector)).not.toContain(otherSelector);
      // Neither named as the purchase button nor used to measure distances from it.
      const words = `${res.summary ?? ''} ${res.evidence.map((e) => e.note).join(' ')}`;
      expect(words).not.toMatch(/“SUBSCRIBE NOW”/);
      expect(words).not.toMatch(/far from the add-to-cart/);
    },
  );
});

describe('pdp.bundle_or_volume_discount: offers, multipacks and lookalikes', () => {
  it('passes on pack-size cards of the same product with a shown saving', async () => {
    const ctx = await contextFor(builderProductPage(), 'product', { ...mobile });
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toMatch(/pack sizes/i);
    expect(res.summary).toMatch(/Save 47%/);
    expect(res.evidence.map((e) => e.text ?? '').join(' ')).toMatch(/6 Bottles of Daily Greens/);
    expectEvidence(res);
  });

  it('names pack prices without claiming a discount when no saving is shown', async () => {
    const ctx = await contextFor(builderProductPage({ packSavings: false }), 'product', {
      ...mobile,
    });
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toMatch(/pack sizes/i);
    expect(res.summary).not.toMatch(/save|saving|discount|off/i);
  });

  it('passes on a purchasable multipack without claiming a discount', async () => {
    const ctx = await contextFor(builderProductPage({ packCards: false }), 'product', {
      ...mobile,
    });
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toMatch(/2-bottle pack/i);
    expect(res.summary).not.toMatch(/save|saving|discount|off/i);
    expect(res.evidence[0]?.text).toMatch(/2 Bottles of Daily Greens/i);
  });

  it('does not count a multipack title without its own purchase control', async () => {
    const ctx = await contextFor(
      builderProductPage({ packCards: false, purchaseControl: 'hidden' }),
      'product',
      { ...mobile },
    );
    expect(evaluate(bundle, ctx).status).toBe('fail');
  });

  it('does not count an ordinary quantity stepper', async () => {
    const stepper =
      '<div class="product-form__quantity quantity"><button type="button" class="quantity__button" name="minus">−</button><input class="quantity__input" type="number" name="quantity" value="1" aria-label="Quantity"><button type="button" class="quantity__button" name="plus">+</button></div>';
    const ctx = await contextFor(productPage({ description: stepper }), 'product', { ...mobile });
    expect(evaluate(bundle, ctx).status).toBe('fail');
  });

  it('does not count an isolated keyword in the footer', async () => {
    const ctx = await contextFor(
      productPage({
        footerLinks: [
          { href: '/collections/bundles', text: 'Bundle & Save' },
          { href: '/policies/refund-policy', text: 'Returns' },
        ],
      }),
      'product',
      { ...mobile },
    );
    expect(evaluate(bundle, ctx).status).toBe('fail');
  });

  it('does not count an unrelated recommendation', async () => {
    const recommendation =
      '<section class="related-products"><h2>You may also like</h2><div class="card"><a href="/products/socks">Crew Socks 3-pack</a><div class="price">$24.00 · Save 10%</div></div></section>';
    const ctx = await contextFor(productPage({ description: recommendation }), 'product', {
      ...mobile,
    });
    expect(evaluate(bundle, ctx).status).toBe('fail');
  });

  it('warns, not passes, when only a bundles app is installed', async () => {
    const ctx = await contextFor(productPage(), 'product', {
      ...mobile,
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [
          { name: 'Fast Bundle', category: 'bundles_volume_discounts', matchedOn: 'x' },
        ],
      },
    });
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toMatch(/no offer visible/i);
  });

  it('still passes on a quantity-break offer', async () => {
    const ctx = await contextFor(productPage({ bundle: true }), 'product', { ...mobile });
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.text).toMatch(/Buy 2, save 10%/);
  });

  it('keeps the whole amount of a money saving in the summary: “Save $20”', async () => {
    const ctx = await contextFor(
      builderProductPage({ packSavingTexts: ['Save $5', 'Save $20', 'Save $12.50'] }),
      'product',
      { ...mobile },
    );
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toBe(
      'Pack sizes of this product are sold with a visible saving, up to “Save $20”.',
    );
    const notes = res.evidence.map((e) => e.note).join(' ');
    expect(notes).toContain('“Save $12.50”');
    expect(notes).toContain('“Save $5”');
  });

  it('keeps the decimals of a money saving: “Save $104.99”', async () => {
    const ctx = await contextFor(
      builderProductPage({ packSavingTexts: ['Save $19', 'Save $104.99', 'Save $50.98'] }),
      'product',
      { ...mobile },
    );
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toBe(
      'Pack sizes of this product are sold with a visible saving, up to “Save $104.99”.',
    );
  });

  it('does not count a regular price shown alone as a saving: “Regular price $69.99”', async () => {
    const ctx = await contextFor(
      builderProductPage({
        packSavingTexts: [null, null, null],
        packRegularPrices: ['$43.99', '$224.94', '$69.99'],
      }),
      'product',
      { ...mobile },
    );
    const page = mobilePage(ctx);
    expect(page.elements.some((e) => e.visible && e.text === 'Regular Price $69.99')).toBe(true);
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toBe(
      'Pack sizes of this product are sold at their own prices (1, 2, 3 and 6 bottles).',
    );
    expect(res.summary).not.toMatch(/save|saving|regular|discount/i);
  });

  it('lists savings that cannot be compared instead of naming a largest one', async () => {
    const ctx = await contextFor(
      builderProductPage({ packSavingTexts: ['Save 10%', 'Save $20', 'Save €15'] }),
      'product',
      { ...mobile },
    );
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).not.toMatch(/up to/);
    expect(res.summary).toContain('“Save 10%”');
    expect(res.summary).toContain('“Save $20”');
    expect(res.summary).toContain('“Save €15”');
  });
});

describe('pdp.delivery_estimate: arrival, schedule, dispatch and returns wording', () => {
  it('ignores a subscription schedule: “Delivered every 30 days”', async () => {
    const ctx = await contextFor(
      productPage({ deliveryEstimate: 'Delivered every 30 days' }),
      'product',
      {
        ...mobile,
      },
    );
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('fail');
    expect(res.evidence.map((e) => e.note).join(' ')).toMatch(/subscription schedule/i);
  });

  it('warns on dispatch timing alone: “Ships within 2 days”', async () => {
    const ctx = await contextFor(
      productPage({ deliveryEstimate: 'Ships within 2 days' }),
      'product',
      {
        ...mobile,
      },
    );
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('warning');
    expect(res.evidence[0]?.text).toBe('Ships within 2 days');
    expect(res.summary).toMatch(/dispatch|ships/i);
  });

  it('passes on an arrival estimate and gives its position: “Arrives in 3–5 business days”', async () => {
    const ctx = await contextFor(
      productPage({ deliveryEstimate: 'Arrives in 3–5 business days' }),
      'product',
      { ...mobile },
    );
    const page = mobilePage(ctx);
    const atc = primaryAddToCart(page);
    const note = page.elements.find((e) => e.visible && e.text === 'Arrives in 3–5 business days');
    if (!atc || !note) throw new Error('fixture changed');
    const gap = note.box.y - (atc.box.y + atc.box.h);
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.text).toBe('Arrives in 3–5 business days');
    expect(res.evidence[0]?.note).toContain(`${gap}px below the “Add to cart” button`);
  });

  it('ignores a returns window: “30-day returns”', async () => {
    const ctx = await contextFor(
      productPage({ returnsNote: '30-day returns. Return within 30 days of delivery.' }),
      'product',
      { ...mobile },
    );
    expect(evaluate(deliveryEstimate, ctx).status).toBe('fail');
  });

  it('cites the arrival estimate on a page that also has a delivery schedule', async () => {
    const ctx = await contextFor(
      builderProductPage({ noteBelowButton: 'Order today and it arrives in 3–5 business days.' }),
      'product',
      { ...mobile },
    );
    const page = mobilePage(ctx);
    const atc = primaryAddToCart(page);
    const note = page.elements.find(
      (e) => e.visible && e.text === 'Order today and it arrives in 3–5 business days.',
    );
    if (!atc || !note) throw new Error('fixture changed');
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.text).toBe('Order today and it arrives in 3–5 business days.');
    expect(res.evidence[0]?.note).toContain(
      `${note.box.y - (atc.box.y + atc.box.h)}px below the “SUBSCRIBE NOW” button`,
    );
  });

  it('fails on the reproduced page: a schedule and a hidden dispatch policy are not an estimate', async () => {
    const ctx = await contextFor(builderProductPage(), 'product', { ...mobile });
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('fail');
    expect(res.evidence[0]?.text).toBe('SUBSCRIBE NOW');
    expect(res.evidence.map((e) => e.note).join(' ')).toMatch(/Delivery every 30 Days/);
  });

  it('is not detectable when an estimate exists but the purchase control was not captured', async () => {
    const ctx = await contextFor(
      builderProductPage({
        purchaseControl: 'hidden',
        packCards: false,
        noteBelowButton: 'Arrives in 3–5 business days',
      }),
      'product',
      { ...mobile },
    );
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toMatch(/purchase (button|control)/i);
  });

  it('does not pass on “Delivery estimate unavailable” beside the button', async () => {
    const ctx = await contextFor(
      productPage({ deliveryEstimate: 'Delivery estimate unavailable' }),
      'product',
      { ...mobile },
    );
    const res = evaluate(deliveryEstimate, ctx);
    // The widget gave the capture no date; shoppers elsewhere may get one, so it is uncertain.
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toContain('“Delivery estimate unavailable”');
    expect(res.summary).toMatch(/no arrival date or time/i);
  });

  it('does not pass on “Delivery date calculated at checkout” beside the button', async () => {
    const ctx = await contextFor(
      productPage({ deliveryEstimate: 'Delivery date calculated at checkout' }),
      'product',
      { ...mobile },
    );
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('fail');
    expect(res.summary).toBe('No delivery estimate on the product page.');
    expect(res.evidence[0]?.text).toMatch(/Add to cart/);
    const notes = res.evidence.map((e) => e.note).join(' ');
    expect(notes).toContain('“Delivery date calculated at checkout”');
    expect(notes).toMatch(/no arrival date or time/i);
  });

  it('cites the real estimate when placeholder wording is also beside the button', async () => {
    const ctx = await contextFor(
      productPage({
        shippingNote: 'Delivery date: unavailable',
        returnsNote: 'Delivery date calculated at checkout',
        deliveryEstimate: 'Arrives in 3–5 business days',
      }),
      'product',
      { ...mobile },
    );
    const page = mobilePage(ctx);
    const atc = primaryAddToCart(page);
    const note = page.elements.find((e) => e.visible && e.text === 'Arrives in 3–5 business days');
    if (!atc || !note) throw new Error('fixture changed');
    const res = evaluate(deliveryEstimate, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toBe('Delivery estimate: “Arrives in 3–5 business days”.');
    expect(res.evidence[0]?.text).toBe('Arrives in 3–5 business days');
    expect(res.evidence[0]?.note).toContain(
      `${note.box.y - (atc.box.y + atc.box.h)}px below the “Add to cart” button`,
    );
  });
});

describe('other checks that use the purchase control, on the reproduced page', () => {
  it('pdp.shipping_returns_near_atc: a schedule in a container is not shipping info', async () => {
    const ctx = await contextFor(builderProductPage(), 'product', { ...mobile });
    const res = evaluate(shippingReturns, ctx);
    expect(res.status).toBe('fail');
    expect(res.summary).toMatch(/No shipping or returns information/);
    // Not the page wrapper that holds the button, and not a pack card's button further down.
    expect(res.evidence.map((e) => e.selector ?? '')).not.toContain('body > main');
    expect(res.evidence[0]?.text).toBe('SUBSCRIBE NOW');
    expect(res.evidence[0]?.selector).not.toMatch(/s-pack/);
  });

  it('pdp.shipping_returns_near_atc: cites the arrival time, not a delivery-date placeholder', async () => {
    const ctx = await contextFor(
      builderProductPage({
        noteBelowButton:
          '<p>Delivery date calculated at checkout</p><p>Order today and it arrives in 3–5 business days.</p>',
      }),
      'product',
      { ...mobile },
    );
    const res = evaluate(shippingReturns, ctx);
    expect(res.evidence[0]?.text).toBe('Order today and it arrives in 3–5 business days.');
    expect(res.evidence.map((e) => e.note).join(' ')).not.toContain(
      '“Delivery date calculated at checkout”',
    );
  });

  it('pdp.price_clarity: measures the price against the page’s own purchase control', async () => {
    const ctx = await contextFor(builderProductPage(), 'product', { ...mobile });
    const res = evaluate(priceClarity, ctx);
    expect(res.summary ?? '').not.toMatch(/far from the add-to-cart/);
  });
});
