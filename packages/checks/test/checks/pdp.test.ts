import { describe, expect, it } from 'vitest';
import type { ProductSummary } from '@storelens/shared';
import atcAboveFold from '../../src/checks/pdp/pdp.atc_above_fold_mobile.js';
import stickyAtc from '../../src/checks/pdp/pdp.sticky_atc.js';
import imageCount from '../../src/checks/pdp/pdp.image_count.js';
import reviewsNearTitle from '../../src/checks/pdp/pdp.reviews_near_title.js';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity.js';
import shippingReturns from '../../src/checks/pdp/pdp.shipping_returns_near_atc.js';
import deliveryEstimate from '../../src/checks/pdp/pdp.delivery_estimate.js';
import expressPayments from '../../src/checks/pdp/pdp.express_payments.js';
import trustBadges from '../../src/checks/pdp/pdp.trust_badges.js';
import descriptionStructure from '../../src/checks/pdp/pdp.description_structure.js';
import variantUx from '../../src/checks/pdp/pdp.variant_ux.js';
import crossSell from '../../src/checks/pdp/pdp.cross_sell.js';
import bundle from '../../src/checks/pdp/pdp.bundle_or_volume_discount.js';
import urgency from '../../src/checks/pdp/pdp.urgency_honest.js';
import { contextFor, productPage, SHOPIFY_PLATFORM } from '../../src/testing/index.js';
import { evaluate, expectEvidence } from '../helpers.js';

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
});
