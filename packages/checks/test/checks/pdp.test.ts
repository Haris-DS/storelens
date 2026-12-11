import subscribeAndSave from '../../src/checks/pdp/pdp.subscribe_and_save';
import photoReviews from '../../src/checks/pdp/pdp.photo_reviews';
import { describe, expect, it } from 'vitest';
import type { ProductSummary } from '@storelens/shared';
import atcAboveFold from '../../src/checks/pdp/pdp.atc_above_fold_mobile';
import stickyAtc from '../../src/checks/pdp/pdp.sticky_atc';
import imageCount from '../../src/checks/pdp/pdp.image_count';
import reviewsNearTitle from '../../src/checks/pdp/pdp.reviews_near_title';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import shippingReturns from '../../src/checks/pdp/pdp.shipping_returns_near_atc';
import deliveryEstimate from '../../src/checks/pdp/pdp.delivery_estimate';
import expressPayments from '../../src/checks/pdp/pdp.express_payments';
import trustBadges from '../../src/checks/pdp/pdp.trust_badges';
import descriptionStructure from '../../src/checks/pdp/pdp.description_structure';
import variantUx from '../../src/checks/pdp/pdp.variant_ux';
import crossSell from '../../src/checks/pdp/pdp.cross_sell';
import bundle from '../../src/checks/pdp/pdp.bundle_or_volume_discount';
import urgency from '../../src/checks/pdp/pdp.urgency_honest';
import { contextFor, productPage, SHOPIFY_PLATFORM } from '../../src/testing/index';
import { findAddToCartButtons, primaryAddToCart } from '../../src/lib/shopify';
import { evaluate, expectEvidence } from '../helpers';

const product = (overrides: Partial<ProductSummary> = {}): ProductSummary => ({
  id: 1,
  handle: 'everyday-blue-hoodie',
  title: 'Everyday Blue Hoodie',
  price: 4900,
  compareAtPrice: null,
  available: true,
  imageCount: 4,
  mediaTypes: ['image', 'image', 'image', 'image'],
  hasVideo: false,
  options: [{ name: 'Size', values: ['S', 'M', 'L'] }],
  variantCount: 3,
  unavailableVariantCount: 0,
  descriptionHtmlLength: 60,
  descriptionText: 'A soft, heavyweight hoodie for everyday wear.',
  tags: [],
  ...overrides,
});

const mobile = { devices: ['mobile'] as const };

describe('add-to-cart detection', () => {
  it('returns the submit button, never the product form that contains it', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    const page = ctx.page('product', 'mobile');
    if (!page) throw new Error('no product page');
    expect(findAddToCartButtons(page).map((b) => [b.tag, b.text])).toEqual([
      ['button', 'Add to cart'],
    ]);
    expect(primaryAddToCart(page)?.tag).toBe('button');
  });
  it('ignores the Shop Pay Installments form above the button (Dawn)', async () => {
    const ctx = await contextFor(productPage({ installmentsForm: true }), 'product', {
      ...mobile,
    });
    const page = ctx.page('product', 'mobile');
    if (!page) throw new Error('no product page');
    const buttons = findAddToCartButtons(page);
    expect(buttons.some((b) => b.tag === 'form')).toBe(false);
    expect(primaryAddToCart(page)?.text).toBe('Add to cart');
  });
  it('still finds a labelled button outside any product form', async () => {
    const ctx = await contextFor(productPage({ stickyAtc: true }), 'product', { ...mobile });
    const page = ctx.page('product', 'mobile');
    if (!page) throw new Error('no product page');
    expect(findAddToCartButtons(page).map((b) => b.text)).toEqual(['Add to cart', 'Add to cart']);
  });
});

describe('pdp.atc_above_fold_mobile', () => {
  it('passes when the button is in the first screen', async () => {
    const ctx = await contextFor(productPage({ galleryHeight: 260 }), 'product', { ...mobile });
    const res = evaluate(atcAboveFold, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('warns when just below, fails when far below', async () => {
    const warn = await contextFor(productPage({ galleryHeight: 650 }), 'product', { ...mobile });
    expect(evaluate(atcAboveFold, warn).status).toBe('warning');
    const fail = await contextFor(productPage({ galleryHeight: 1400 }), 'product', { ...mobile });
    const res = evaluate(atcAboveFold, fail);
    expect(res.status).toBe('fail');
    expect(res.summary).toMatch(/screens below/);
  });
  it('judges the real button, not the Shop Pay Installments form above it', async () => {
    // The installments form (posts to /cart/add, no button) is in the first screen; the real
    // button is below it. It used to be taken for the button, giving a false pass.
    const ctx = await contextFor(
      productPage({ installmentsForm: true, galleryHeight: 520, variants: 'radios' }),
      'product',
      { ...mobile },
    );
    const res = evaluate(atcAboveFold, ctx);
    expect(res.status).toBe('warning');
    expect(res.evidence[0]?.text).toBe('Add to cart');
  });
  it('ignores the sticky bar when judging the primary button', async () => {
    const ctx = await contextFor(productPage({ galleryHeight: 1400, stickyAtc: true }), 'product', {
      ...mobile,
    });
    expect(evaluate(atcAboveFold, ctx).status).toBe('fail');
  });
});

describe('pdp.sticky_atc', () => {
  it('passes with a sticky bar', async () => {
    const ctx = await contextFor(productPage({ stickyAtc: true }), 'product', { ...mobile });
    const res = evaluate(stickyAtc, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails without', async () => {
    const ctx = await contextFor(productPage({ stickyAtc: false }), 'product', { ...mobile });
    expect(evaluate(stickyAtc, ctx).status).toBe('fail');
  });
});

describe('pdp.image_count', () => {
  it('passes with ≥4 images plus zoom and video (from product JSON)', async () => {
    const ctx = await contextFor(
      productPage({ imageCount: 5, hasZoom: true, hasVideo: true }),
      'product',
      {
        ...mobile,
        product: product({ imageCount: 5, hasVideo: true }),
      },
    );
    const res = evaluate(imageCount, ctx);
    expect(res.status).toBe('pass');
    expect(res.vars?.productName).toBe('Everyday Blue Hoodie');
  });
  it('warns with 4 images but no zoom or video', async () => {
    const ctx = await contextFor(productPage({ imageCount: 4 }), 'product', {
      ...mobile,
      product: product(),
    });
    const res = evaluate(imageCount, ctx);
    expect(res.status).toBe('warning');
    expect(res.impact).toBe(2);
  });
  it('fails with a single image and falls back to DOM counting without product JSON', async () => {
    const ctx = await contextFor(productPage({ imageCount: 1 }), 'product', { ...mobile });
    const res = evaluate(imageCount, ctx);
    expect(res.status).toBe('fail');
    expect(res.evidence[0]?.metric?.value).toBe(1);
  });
});

describe('pdp.reviews_near_title', () => {
  it('passes when the rating is right under the title', async () => {
    const ctx = await contextFor(productPage({ ratingNearTitle: true }), 'product', { ...mobile });
    expect(evaluate(reviewsNearTitle, ctx).status).toBe('pass');
  });
  it('fails without a rating', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    const res = evaluate(reviewsNearTitle, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
  it('warns when the rating widget is far below the title', async () => {
    const html = productPage({
      bodyExtra:
        '<div style="height:900px"></div><div class="product-rating" aria-label="4.8 out of 5 stars"><span class="stars">★★★★★</span> 4.8 (212 reviews)</div>',
    });
    const ctx = await contextFor(html, 'product', { ...mobile });
    expect(evaluate(reviewsNearTitle, ctx).status).toBe('warning');
  });
});

describe('pdp.price_clarity', () => {
  it('passes for a regular price', async () => {
    const ctx = await contextFor(productPage({ price: '$49.00' }), 'product', {
      ...mobile,
      product: product(),
    });
    const res = evaluate(priceClarity, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('passes for a sale with compare-at and savings', async () => {
    const ctx = await contextFor(
      productPage({ price: '$39.00', compareAtPrice: '$49.00', savingsText: 'Save 20%' }),
      'product',
      {
        ...mobile,
        product: product({ price: 3900, compareAtPrice: 4900 }),
      },
    );
    const res = evaluate(priceClarity, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence).toHaveLength(3);
  });
  it('fails when discounted but compare-at is hidden', async () => {
    const ctx = await contextFor(productPage({ price: '$39.00' }), 'product', {
      ...mobile,
      product: product({ price: 3900, compareAtPrice: 4900 }),
    });
    const res = evaluate(priceClarity, ctx);
    expect(res.status).toBe('fail');
    expect(res.summary).toContain('original price is not shown');
  });
  it('warns when savings are not shown', async () => {
    const ctx = await contextFor(
      productPage({ price: '$39.00', compareAtPrice: '$49.00' }),
      'product',
      { ...mobile, product: product({ price: 3900, compareAtPrice: 4900 }) },
    );
    const res = evaluate(priceClarity, ctx);
    expect(res.status).toBe('warning');
  });
});

describe('pdp.shipping_returns_near_atc', () => {
  it('passes with both near the button', async () => {
    const ctx = await contextFor(
      productPage({
        shippingNote: 'Free shipping on orders over $75',
        returnsNote: 'Free 30-day returns',
      }),
      'product',
      { ...mobile },
    );
    expect(evaluate(shippingReturns, ctx).status).toBe('pass');
  });
  it('warns with only one', async () => {
    const ctx = await contextFor(
      productPage({ shippingNote: 'Ships in 1–2 business days' }),
      'product',
      { ...mobile },
    );
    const res = evaluate(shippingReturns, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toContain('returns is missing');
  });
  it('fails with neither (footer links do not count)', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    const res = evaluate(shippingReturns, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('pdp.delivery_estimate', () => {
  it('passes with an estimate near the button', async () => {
    const ctx = await contextFor(
      productPage({ deliveryEstimate: 'Order within 3 hours to get it by Friday, Nov 7' }),
      'product',
      { ...mobile },
    );
    expect(evaluate(deliveryEstimate, ctx).status).toBe('pass');
  });
  it('fails without', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    expect(evaluate(deliveryEstimate, ctx).status).toBe('fail');
  });
});

describe('pdp.express_payments', () => {
  it('passes with dynamic checkout buttons', async () => {
    const ctx = await contextFor(productPage({ expressPayments: true }), 'product', { ...mobile });
    const res = evaluate(expressPayments, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails without', async () => {
    const ctx = await contextFor(productPage({ expressPayments: false }), 'product', { ...mobile });
    expect(evaluate(expressPayments, ctx).status).toBe('fail');
  });
});

describe('pdp.trust_badges', () => {
  it('passes with guarantee + secure checkout', async () => {
    const ctx = await contextFor(productPage({ trustBadges: true }), 'product', { ...mobile });
    const res = evaluate(trustBadges, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence.length).toBeGreaterThanOrEqual(2);
  });
  it('warns with a single signal', async () => {
    const ctx = await contextFor(
      productPage({ returnsNote: '30-day money-back guarantee' }),
      'product',
      { ...mobile },
    );
    expect(evaluate(trustBadges, ctx).status).toBe('warning');
  });
  it('fails with none', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    expect(evaluate(trustBadges, ctx).status).toBe('fail');
  });
});

describe('pdp.description_structure (hybrid)', () => {
  it('passes deterministically with bullets', async () => {
    const desc =
      '<p>Warm, soft, built to last.</p><ul><li>Keeps you warm to -10°C thanks to 400gsm fleece</li><li>Holds its shape wash after wash</li><li>Hidden phone pocket</li></ul>';
    const ctx = await contextFor(productPage({ description: desc }), 'product', { ...mobile });
    const res = evaluate(descriptionStructure, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails deterministically on a wall of text', async () => {
    const wall = `<p>${'This hoodie is made from premium cotton and polyester blend fabric that has been carefully selected for durability. '.repeat(10)}</p>`;
    const ctx = await contextFor(productPage({ description: wall }), 'product', { ...mobile });
    const res = evaluate(descriptionStructure, ctx);
    expect(res.status).toBe('fail');
    expect(res.summary).toContain('wall of text');
  });
  it('fails on a near-empty description', async () => {
    const ctx = await contextFor(productPage({ description: '<p>Nice hoodie.</p>' }), 'product', {
      ...mobile,
    });
    expect(evaluate(descriptionStructure, ctx).status).toBe('fail');
  });
  it('defers ambiguous cases to the LLM and builds an input', async () => {
    const mid = `<p>${'A solid everyday hoodie with a relaxed fit and a soft brushed interior for comfort. '.repeat(4)}</p><p>Available in three sizes.</p>`;
    const ctx = await contextFor(productPage({ description: mid }), 'product', { ...mobile });
    expect(descriptionStructure.evaluate!(ctx)).toBeNull();
    const input = descriptionStructure.llm!.buildInput(ctx);
    expect(input?.images).toEqual([{ pageType: 'product', device: 'mobile', kind: 'fullPage' }]);
    expect(input?.text).toContain('relaxed fit');
  });
});

describe('pdp.variant_ux', () => {
  it('passes with radio buttons and marked sold-out option', async () => {
    const ctx = await contextFor(
      productPage({ variants: 'radios', soldOutVariant: true }),
      'product',
      {
        ...mobile,
        product: product({ unavailableVariantCount: 1 }),
      },
    );
    const res = evaluate(variantUx, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('passes with swatches', async () => {
    const ctx = await contextFor(productPage({ variants: 'swatches' }), 'product', {
      ...mobile,
      product: product({ options: [{ name: 'Color', values: ['Blue', 'Black', 'Red'] }] }),
    });
    expect(evaluate(variantUx, ctx).status).toBe('pass');
  });
  it('warns on a dropdown', async () => {
    const ctx = await contextFor(productPage({ variants: 'select' }), 'product', {
      ...mobile,
      product: product(),
    });
    const res = evaluate(variantUx, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toContain('dropdown');
  });
  it('fails on a dropdown with unmarked sold-out variants', async () => {
    const ctx = await contextFor(
      productPage({ variants: 'select', soldOutVariant: false }),
      'product',
      { ...mobile, product: product({ unavailableVariantCount: 1 }) },
    );
    expect(evaluate(variantUx, ctx).status).toBe('fail');
  });
  it('passes single-variant products', async () => {
    const ctx = await contextFor(productPage({ variants: 'none' }), 'product', {
      ...mobile,
      product: product({
        options: [{ name: 'Title', values: ['Default Title'] }],
        variantCount: 1,
      }),
    });
    expect(evaluate(variantUx, ctx).status).toBe('pass');
  });
});

describe('pdp.cross_sell', () => {
  it('passes with a complementary products section', async () => {
    const ctx = await contextFor(productPage({ crossSell: true }), 'product', { ...mobile });
    const res = evaluate(crossSell, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toContain('2 products');
  });
  it('fails without', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    expect(evaluate(crossSell, ctx).status).toBe('fail');
  });
  it('warns when an upsell app is installed but nothing rendered', async () => {
    const ctx = await contextFor(productPage(), 'product', {
      ...mobile,
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [
          {
            name: 'Rebuy',
            category: 'upsell_cross_sell',
            matchedOn: 'https://cdn.rebuyengine.com/x.js',
          },
        ],
      },
    });
    expect(evaluate(crossSell, ctx).status).toBe('warning');
  });
});

describe('pdp.bundle_or_volume_discount', () => {
  it('passes with a quantity break offer', async () => {
    const ctx = await contextFor(productPage({ bundle: true }), 'product', { ...mobile });
    expect(evaluate(bundle, ctx).status).toBe('pass');
  });
  it('fails without', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    const res = evaluate(bundle, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('pdp.urgency_honest', () => {
  it('passes with real low-stock messaging', async () => {
    const ctx = await contextFor(productPage({ urgency: 'Low stock — only 3 left' }), 'product', {
      ...mobile,
    });
    const res = evaluate(urgency, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails on a countdown without a deadline', async () => {
    const ctx = await contextFor(productPage({ countdown: true }), 'product', { ...mobile });
    const res = evaluate(urgency, ctx);
    expect(res.status).toBe('fail');
    expect(res.summary).toContain('trust risk');
  });
  it('warns softly when no urgency cues exist', async () => {
    const ctx = await contextFor(productPage(), 'product', { ...mobile });
    const res = evaluate(urgency, ctx);
    expect(res.status).toBe('warning');
    expect(res.impact).toBe(2);
  });
  it('does not mistake opening hours or dispatch cut-offs for a countdown', async () => {
    const ctx = await contextFor(
      productPage({
        shippingNote: 'Order before 2:00pm for same-day dispatch',
        deliveryEstimate: 'Orders placed by 14:00 ship the same day',
        description:
          '<p>Questions? Our team is here Mon–Fri 9:00–17:00.</p><p>Showroom open daily 10:00 - 18:00.</p>',
      }),
      'product',
      { ...mobile },
    );
    const res = evaluate(urgency, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).not.toContain('countdown');
  });
  it('still flags a countdown without a deadline, and accepts a real dispatch countdown', async () => {
    const fake = await contextFor(
      productPage({ urgency: 'Hurry! Offer ends in 09:59' }),
      'product',
      {
        ...mobile,
      },
    );
    expect(evaluate(urgency, fake).status).toBe('fail');
    const real = await contextFor(
      productPage({ shippingNote: 'Order within 2h 15m for same-day dispatch' }),
      'product',
      { ...mobile },
    );
    const res = evaluate(urgency, real);
    expect(res.status).toBe('pass');
    expect(res.evidence.some((e) => e.note.includes('concrete deadline'))).toBe(true);
  });
});

describe('pdp.subscribe_and_save', () => {
  const consumable = '<p>60 capsules per bottle. Take two daily with food.</p>';
  it('passes when a selling plan option is shown', async () => {
    const ctx = await contextFor(
      productPage({
        description:
          consumable +
          '<fieldset><label><input type="radio" name="selling_plan" value="1"> Subscribe &amp; save 15% — delivered every 30 days</label></fieldset>',
      }),
      'product',
      { devices: ['mobile'] },
    );
    expect(evaluate(subscribeAndSave, ctx).status).toBe('pass');
  });
  it('fails (as a hypothesis) for a replenishable product without subscriptions', async () => {
    const ctx = await contextFor(productPage({ description: consumable }), 'product', {
      devices: ['mobile'],
    });
    const res = evaluate(subscribeAndSave, ctx);
    expect(res.status).toBe('fail');
    expect(res.confidence).toBeLessThan(0.7);
  });
  it('is not assessed for one-off products like apparel', async () => {
    const ctx = await contextFor(productPage(), 'product', { devices: ['mobile'] });
    expect(evaluate(subscribeAndSave, ctx).status).toBe('not_detectable');
  });
  it('warns when a subscription app is installed but no option is shown', async () => {
    const ctx = await contextFor(productPage(), 'product', {
      devices: ['mobile'],
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [{ name: 'Recharge', category: 'subscriptions', matchedOn: 'x' }],
      },
    });
    expect(evaluate(subscribeAndSave, ctx).status).toBe('warning');
  });
});

describe('pdp.photo_reviews', () => {
  it('passes when customer photos are visible', async () => {
    const ctx = await contextFor(
      productPage({
        description:
          '<div class="jdgm-rev__pics"><img src="data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'200\' height=\'200\'></svg>" width="200" height="200" alt="Customer photo"></div>',
      }),
      'product',
      { devices: ['mobile'] },
    );
    expect(evaluate(photoReviews, ctx).status).toBe('pass');
  });
  it('fails without customer photos', async () => {
    const ctx = await contextFor(productPage(), 'product', { devices: ['mobile'] });
    expect(evaluate(photoReviews, ctx).status).toBe('fail');
  });
  it('cannot verify when a reviews app is installed but its gallery did not render', async () => {
    const ctx = await contextFor(productPage(), 'product', {
      devices: ['mobile'],
      platform: {
        ...SHOPIFY_PLATFORM,
        detectedApps: [{ name: 'Loox', category: 'reviews', matchedOn: 'x' }],
      },
    });
    expect(evaluate(photoReviews, ctx).status).toBe('not_detectable');
  });
});
