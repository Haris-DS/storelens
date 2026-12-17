import { describe, expect, it } from 'vitest';
import type { CheckResult, ProductSummary } from '@storelens/shared';
import type { CheckDefinition, CheckContext } from '../../src/index';
import badges from '../../src/checks/collection/collection.badges';
import filtersSort from '../../src/checks/collection/collection.filters_sort';
import collectionPrice from '../../src/checks/collection/collection.price_visible';
import reviewsApp from '../../src/checks/global/global.reviews_app';
import bestsellers from '../../src/checks/home/home.bestsellers';
import deliveryEstimate from '../../src/checks/pdp/pdp.delivery_estimate';
import imageCount from '../../src/checks/pdp/pdp.image_count';
import photoReviews from '../../src/checks/pdp/pdp.photo_reviews';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import reviewsNearTitle from '../../src/checks/pdp/pdp.reviews_near_title';
import stickyAtc from '../../src/checks/pdp/pdp.sticky_atc';
import subscribe from '../../src/checks/pdp/pdp.subscribe_and_save';
import { detectApps } from '../../src/lib/known-apps';
import {
  buildContext,
  captureFixture,
  collectionPage,
  contextFor,
  packPickerPage,
  storeChrome,
} from '../../src/testing/index';
import type { PackPickerPageOptions } from '../../src/testing/index';
import { evaluate, expectEvidence } from '../helpers';

/*
 * Results that were wrong on a real store, reproduced on a made-up supplement page
 * (`packPickerPage`) and made-up collections. Each group also holds the neighbouring cases that
 * must keep their result, so a fix for one page does not hide a real problem on another.
 */

const url = 'https://fixture.test/products/magnesium-glycinate';
const monthly = { id: '690030', name: 'Deliver every 30 days', recurring: true };

const magnesium: ProductSummary = {
  id: 4100,
  handle: 'magnesium-glycinate',
  title: 'Magnesium Glycinate 400 mg',
  price: 2895,
  compareAtPrice: 3895,
  available: true,
  imageCount: 6,
  mediaTypes: ['image'],
  hasVideo: false,
  options: [],
  variantCount: 1,
  unavailableVariantCount: 0,
  descriptionHtmlLength: 40,
  descriptionText: 'Magnesium glycinate, 60 capsules per jar.',
  tags: [],
  sellingPlans: { count: 1, plans: [monthly] },
};

async function run(
  check: CheckDefinition,
  options: PackPickerPageOptions = {},
  product: Partial<ProductSummary> = {},
): Promise<CheckResult> {
  const ctx = await contextFor(packPickerPage(options), 'product', {
    devices: ['mobile'],
    url,
    product: { ...magnesium, ...product },
  });
  const res = evaluate(check, ctx);
  expectEvidence(res);
  return res;
}

const notes = (res: CheckResult) => res.evidence.map((e) => e.note).join('\n');

describe('pdp.subscribe_and_save: a subscription nobody chose', () => {
  it('fails when Add to cart submits a recurring plan the purchase area never mentions', async () => {
    const res = await run(subscribe);
    expect(res.status).toBe('fail');
    expect(res.summary).toBe(
      'Add to cart starts a subscription that the purchase area does not mention.',
    );
    expect(notes(res)).toContain('“Add to cart” submits the plan “Deliver every 30 days”');
    // The evidence points at the button shoppers press, not at a hidden field.
    expect(res.evidence[0]?.text).toBe('Add to cart');
  });

  it('quotes wording far from the button instead of claiming there is none', async () => {
    const res = await run(subscribe, { closingText: 'Free shipping, cancel anytime.' });
    expect(res.status).toBe('fail');
    expect(notes(res)).toContain('cancel anytime');
    expect(notes(res)).toMatch(/px below the button/);
    expect(notes(res)).not.toMatch(/no subscription wording anywhere/i);
  });

  it('reads long small print by its place on the page', async () => {
    const smallPrint =
      'By placing this order you agree to our terms and to the way we handle your data, and you accept that the jars in your pack are sent to you again every 30 days and charged to the same card until you end this arrangement in your account, which you can do at any moment without giving a reason.';
    const near = await run(subscribe, { noteAboveButton: smallPrint });
    expect(near.status).toBe('pass');
    const far = await run(subscribe, { closingText: smallPrint });
    expect(far.status).toBe('fail');
    expect(notes(far)).toContain('away from the button: “every 30 days”');
  });

  it('does not take a newsletter sign-up for subscription wording', async () => {
    const res = await run(subscribe, {
      closingText: 'Subscribe to our newsletter for 10% off your first order.',
    });
    expect(res.status).toBe('fail');
    expect(notes(res)).not.toContain('newsletter');
  });

  it('adds what the cart says once the product is in it', async () => {
    const [product, cart] = await Promise.all([
      captureFixture(packPickerPage(), {
        pageType: 'product',
        device: 'mobile',
        url,
        product: magnesium,
      }),
      captureFixture(
        storeChrome(
          '<h1>Your cart</h1><p>Magnesium Glycinate 400 mg</p><p>Deliver every 30 days</p>',
        ),
        {
          pageType: 'cart',
          device: 'mobile',
          cart: {
            itemCount: 1,
            totalPrice: 2895,
            currency: 'USD',
            items: [
              {
                title: 'Magnesium Glycinate 400 mg',
                price: 2895,
                quantity: 1,
                productId: 4100,
                sellingPlan: monthly,
              },
            ],
          },
        },
      ),
    ]);
    const res = evaluate(subscribe, buildContext([product, cart]));
    expect(res.status).toBe('fail');
    expect(notes(res)).toContain(
      'the cart held 1 × “Magnesium Glycinate 400 mg” on the plan “Deliver every 30 days”',
    );
  });

  it.each([
    ['the app’s block is visible', { offerVisible: true }],
    [
      'small print above the button says so',
      { noteAboveButton: 'Renews monthly until you cancel.' },
    ],
    ['the schedule is above the button', { noteAboveButton: 'Deliver every 30 days' }],
    ['another language says so', { noteAboveButton: 'Abonnement, jederzeit kündbar' }],
    ['a script fills the plan on a choice', { planField: 'empty' }],
  ] as [string, PackPickerPageOptions][])('keeps the pass when %s', async (_case, options) => {
    expect((await run(subscribe, options)).status).toBe('pass');
  });

  it('reaches no verdict when Shopify does not say that the plan recurs', async () => {
    const unknown = await run(subscribe, {}, { sellingPlans: undefined });
    expect(unknown.status).toBe('not_detectable');
  });

  it('does not call a pre-order a hidden subscription', async () => {
    const res = await run(
      subscribe,
      {},
      { sellingPlans: { count: 1, plans: [{ ...monthly, name: 'Pre-order', recurring: false }] } },
    );
    expect(res.status).toBe('not_detectable');
  });
});

describe('pdp.sticky_atc: a sticky bar whose button has its own label', () => {
  it('counts the bar and says what its button says', async () => {
    const res = await run(stickyAtc);
    expect(res.status).toBe('pass');
    expect(res.confidence).toBeLessThan(1);
    expect(notes(res)).toContain('“Pick my pack”');
    expect(notes(res)).not.toContain('add-to-cart button is present');
  });

  it.each([
    ['there is no bar', { stickyButton: null }],
    ['the bar only opens the cart', { stickyButton: 'View cart' }],
    ['the bar shows no product or price', { stickyDetails: false, stickyButton: 'Chat with us' }],
  ] as [string, PackPickerPageOptions][])('still fails when %s', async (_case, options) => {
    expect((await run(stickyAtc, options)).status).toBe('fail');
  });
});

describe('pdp.price_clarity: packs with a price each', () => {
  it('reads the pack price, not the daily price or the saving', async () => {
    const res = await run(priceClarity);
    expect(res.evidence[0]?.note).toContain('Price shown: “$28.95”');
    expect(notes(res)).toContain('Original price shown struck through: “$38.95”');
    expect(res.summary).not.toContain('original price is not shown');
    expect(res.summary).not.toContain('far from the add-to-cart button');
    expect(res.status).not.toBe('fail');
  });

  it('still reports a discount whose original price is missing', async () => {
    const res = await run(priceClarity, { oldPrice: false });
    expect(res.status).toBe('fail');
    expect(res.summary).toContain('the original price is not shown');
  });
});

describe('customer videos and photos outside a reviews app', () => {
  it('counts videos under a customer heading', async () => {
    const res = await run(photoReviews);
    expect(res.status).toBe('pass');
    expect(notes(res)).toContain('“Hear from our community”');
  });

  it('counts photos under a customer label', async () => {
    const res = await run(photoReviews, { videoHeading: null, photoHeading: 'Real customers' });
    expect(res.status).toBe('pass');
    expect(notes(res)).toContain('“Real customers”');
  });

  it.each([
    ['there are none', { videoHeading: null }],
    ['the videos are the brand’s own', { videoHeading: 'How we make it' }],
    ['the photos are the brand’s own', { videoHeading: null, photoHeading: 'Our ingredients' }],
  ] as [string, PackPickerPageOptions][])('still fails when %s', async (_case, options) => {
    expect((await run(photoReviews, options)).status).toBe('fail');
  });

  it('does not say the page has no video when only the gallery has none', async () => {
    const shown = await run(imageCount);
    expect(notes(shown)).toContain('no video in the product gallery');
    expect(notes(shown)).toContain('3 videos are shown elsewhere on the page');
    const none = await run(imageCount, { videoHeading: null });
    expect(notes(none)).not.toContain('elsewhere');
    // A video further down does not replace one in the gallery.
    expect(shown.status).toBe(none.status);
  });
});

describe('star ratings and the names under quotes', () => {
  it('does not read a quoted customer’s name as a star rating', async () => {
    const res = await run(reviewsNearTitle);
    expect(res.status).toBe('fail');
    expect(notes(res)).not.toContain('Maya');
  });

  it('warns about a real rating far below the title', async () => {
    const res = await run(reviewsNearTitle, { reviewsSection: true });
    expect(res.status).toBe('warning');
    expect(res.evidence[1]?.text).toContain('★');
  });

  it('passes a star rating under the title', async () => {
    const res = await run(reviewsNearTitle, { starsUnderTitle: true });
    expect(res.status).toBe('pass');
    expect(notes(res)).toContain('4.8');
  });

  it.each([
    '<div class="review-stars"><svg width="80" height="16"></svg></div>',
    '<div class="rating-summary">4,8</div>',
    '<span class="reviews-count">212</span>',
    '<div class="score-icons" role="img" aria-label="4.5 out of 5 stars" style="width:80px;height:16px"></div>',
  ])('still recognises %s', async (badge) => {
    const html = packPickerPage().replace('</h1>', `</h1>${badge}`);
    const ctx = await contextFor(html, 'product', { devices: ['mobile'], url, product: magnesium });
    expect(evaluate(reviewsNearTitle, ctx).status).toBe('pass');
  });

  it('shows the rating, not a name, as proof that reviews are displayed', async () => {
    const res = await run(reviewsApp, { reviewsSection: true });
    expect(res.status).toBe('pass');
    expect(res.evidence[0]?.text).toContain('★');
  });

  it('recognises Judge.me when Shopify serves its script, without crediting it for the reviews', async () => {
    const script =
      'https://cdn.shopify.com/extensions/01a0aaaa-1111-7222-8333-444455556666/judgeme-903/assets/loader.js';
    expect(detectApps([script]).map((a) => a.name)).toContain('Judge.me');
  });
});

describe('pdp.delivery_estimate: daily use is not a delivery schedule', () => {
  it('does not quote “Take it every day” as a subscription schedule', async () => {
    const res = await run(deliveryEstimate);
    expect(res.status).toBe('fail');
    expect(notes(res)).not.toContain('every day');
  });
});

describe('cards that are one tall link', () => {
  const collection = (options: Parameters<typeof collectionPage>[0]): Promise<CheckContext> =>
    contextFor(collectionPage(options), 'collection', { devices: ['mobile'] });

  it('finds the price at the end of the card', async () => {
    const res = evaluate(
      collectionPrice,
      await collection({ cardIsLink: true, productCount: 5, showCompareAt: true }),
    );
    expect(res.status).toBe('pass');
    expect(res.summary).toBe('5 of 5 cards show a price.');
    expect(notes(res)).toContain('struck through');
  });

  it('still fails cards without a price', async () => {
    const res = evaluate(
      collectionPrice,
      await collection({ cardIsLink: true, productCount: 5, showPrices: false }),
    );
    expect(res.status).toBe('fail');
  });

  it('counts the same cards on the homepage', async () => {
    const html = collectionPage({ cardIsLink: true, productCount: 4, announcementText: null });
    const ctx = await contextFor(html, 'home', { devices: ['mobile'] });
    expect(evaluate(bestsellers, ctx).summary).toBe('4 products shown, 4 with prices.');
  });
});

describe('collections too small to filter or compare', () => {
  const results = async (productCount: number) => {
    const ctx = await contextFor(collectionPage({ productCount }), 'collection', {
      devices: ['mobile'],
    });
    return { filters: evaluate(filtersSort, ctx), badges: evaluate(badges, ctx) };
  };

  it('does not ask a one-product collection for filters, sorting or badges', async () => {
    const res = await results(1);
    expect(res.filters.status).toBe('not_detectable');
    expect(res.filters.summary).toContain('1 product');
    expect(res.badges.status).toBe('not_detectable');
  });

  it('still asks a normal collection for them', async () => {
    const res = await results(8);
    expect(res.filters.status).toBe('fail');
    expect(res.badges.status).toBe('fail');
  });
});
