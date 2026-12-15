import { describe, expect, it } from 'vitest';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import subscribe from '../../src/checks/pdp/pdp.subscribe_and_save';
import { builderProductPage, contextFor, productPage } from '../../src/testing/index';
import type { ProductPageOptions } from '../../src/testing/index';
import type { CheckContext } from '../../src/index';
import type { ProductSummary, SellingPlans } from '@storelens/shared';
import { belongsToOtherProduct, ownProductText } from '../../src/lib/shopify';
import { evaluate } from '../helpers';

/*
 * Product pages often show other products: Dawn's "You may also like" section, a page builder's
 * "Customers also bought" row, or pack-size cards. Their prices, savings and subscription offers
 * are not the audited product's. Here the other product (a greens powder, on sale, with
 * "Subscribe & save 15%") sits in a card below the audited product (a protein powder or a hoodie).
 */

const url = 'https://fixture.test/products/daily-protein-powder';
const protein = {
  title: 'Daily Protein Powder',
  price: '$79.00',
  description: '<p>Whey protein, 30 servings per tub.</p>',
};

function summary(price: number, compareAtPrice: number | null): ProductSummary {
  return {
    id: 4001,
    handle: 'daily-protein-powder',
    title: 'Daily Protein Powder',
    price,
    compareAtPrice,
    available: true,
    imageCount: 4,
    mediaTypes: ['image'],
    hasVideo: false,
    options: [],
    variantCount: 1,
    unavailableVariantCount: 0,
    descriptionHtmlLength: 40,
    descriptionText: 'Whey protein, 30 servings per tub.',
    tags: [],
  };
}

async function context(html: string, product?: ProductSummary): Promise<CheckContext> {
  return contextFor(html, 'product', { devices: ['mobile'], url, ...(product ? { product } : {}) });
}

function notes(result: { evidence: { note: string }[] }): string {
  return result.evidence.map((e) => e.note).join('\n');
}

describe('elements of other products on a product page', () => {
  it.each(['dawn', 'plain'] as const)(
    'attributes a %s recommendation card to the other product and keeps the page’s own',
    async (kind) => {
      const ctx = await context(productPage({ ...protein, recommendationCard: kind }));
      const page = ctx.page('product', 'mobile');
      if (!page) throw new Error('no product page');
      const byText = (text: string) => {
        const el = page.textNodes({ includeChrome: true }).find((e) => e.text === text);
        if (!el) throw new Error(`no element “${text}”`);
        return el;
      };
      for (const text of ['$59.99', 'Save 33%', 'Subscribe & save 15% on every order']) {
        expect(belongsToOtherProduct(page, byText(text)), text).toBe(true);
      }
      for (const text of ['Daily Protein Powder', '$79.00', 'Add to cart']) {
        expect(belongsToOtherProduct(page, byText(text)), text).toBe(false);
      }
      const own = ownProductText(page);
      expect(own).toContain('Whey protein, 30 servings per tub.');
      expect(own).not.toContain('Subscribe & save 15%');
      expect(own).not.toContain('$59.99');
    },
  );

  it('attributes pack-size cards that add other products to those products', async () => {
    const ctx = await context(builderProductPage({ purchaseControl: 'absent' }));
    const page = ctx.page('product', 'mobile');
    if (!page) throw new Error('no product page');
    const offer = page.textNodes().find((e) => e.text === 'Auto Subscription Price');
    expect(offer && belongsToOtherProduct(page, offer)).toBe(true);
    const title = page.textNodes().find((e) => e.text === '2 BOTTLES OF DAILY GREENS');
    expect(title && belongsToOtherProduct(page, title)).toBe(false);
  });
});

describe('pdp.price_clarity uses the audited product’s prices only', () => {
  it('does not cite a recommended product’s compare-at price or saving', async () => {
    const ctx = await context(
      productPage({ ...protein, recommendationCard: 'dawn' }),
      summary(7900, null),
    );
    const r = evaluate(priceClarity, ctx);
    expect(r.status).toBe('pass');
    expect(r.summary).toBe('Price is clear.');
    expect(notes(r)).toContain('Price shown: “$79.00”');
    expect(notes(r)).not.toMatch(/\$59\.99|\$39\.99|Save 33%/);
  });

  it.each(['dawn', 'plain'] as const)(
    'does not treat the product as on sale from a %s card when the product data is missing',
    async (kind) => {
      // Without the product's data, "on sale" comes from the page: the card's $59.99 used to be
      // read as this product's original price, lower than its $79.00, which failed the check.
      const ctx = await context(productPage({ ...protein, recommendationCard: kind }));
      const r = evaluate(priceClarity, ctx);
      expect(r.status).toBe('pass');
      expect(r.summary).toBe('Price is clear.');
      expect(notes(r)).not.toMatch(/\$59\.99|Save 33%|not higher/);
    },
  );

  it('still fails a discounted product that hides its own original price', async () => {
    const ctx = await context(
      productPage({ ...protein, price: '$59.00', recommendationCard: 'dawn' }),
      summary(5900, 7900),
    );
    const r = evaluate(priceClarity, ctx);
    expect(r.status).toBe('fail');
    expect(r.summary).toBe(
      'Price issues: the product is discounted but the original price is not shown.',
    );
    expect(notes(r)).not.toContain('$59.99');
  });

  it('cites the audited product’s own sale price and saving next to a recommendation', async () => {
    const ctx = await context(
      productPage({
        ...protein,
        price: '$59.00',
        compareAtPrice: '$79.00',
        savingsText: 'Save 25%',
        recommendationCard: 'dawn',
      }),
      summary(5900, 7900),
    );
    const r = evaluate(priceClarity, ctx);
    expect(r.status).toBe('pass');
    expect(r.summary).toBe('Price, original price and savings are clear.');
    expect(notes(r)).toContain('Original price shown struck through: “$79.00”.');
    expect(notes(r)).toContain('Save 25%');
    expect(notes(r)).not.toMatch(/\$59\.99|Save 33%/);
  });

  it('never quotes a section of pack-size cards as the original price', async () => {
    for (const html of [builderProductPage(), builderProductPage({ purchaseControl: 'absent' })]) {
      const r = evaluate(priceClarity, await context(html));
      for (const e of r.evidence) expect(e.note.length, e.note).toBeLessThanOrEqual(120);
      expect(notes(r)).not.toMatch(/Bottles?.*Bottles?/i);
    }
  });
});

describe('pdp.subscribe_and_save counts the audited product’s offer only', () => {
  it.each(['dawn', 'plain'] as const)(
    'does not credit a %s card’s subscription offer to a replenishable product',
    async (kind) => {
      const ctx = await context(
        productPage({ ...protein, recommendationCard: kind }),
        summary(7900, null),
      );
      const r = evaluate(subscribe, ctx);
      expect(r.status).toBe('fail');
      expect(r.summary).toBe('Replenishable product without a subscription option (hypothesis).');
      expect(notes(r)).toContain(
        'The subscription offer “Subscribe & save 15% on every order” belongs to another product shown on the page, so it was not counted.',
      );
    },
  );

  it('does not read a recommended product’s wording as this product being replenishable', async () => {
    // The hoodie is not reordered; "30 servings" and the offer are the card's.
    const ctx = await context(productPage({ recommendationCard: 'dawn' }));
    const r = evaluate(subscribe, ctx);
    expect(r.status).toBe('not_detectable');
    expect(r.summary).toBe(
      'This product does not look like something customers reorder, so subscriptions were not assessed.',
    );
  });

  it('credits the audited product’s own subscription option next to a recommendation', async () => {
    const ctx = await context(
      productPage({
        ...protein,
        subscriptionOffer: 'Subscribe &amp; save 10%',
        recommendationCard: 'dawn',
      }),
      summary(7900, null),
    );
    const r = evaluate(subscribe, ctx);
    expect(r.status).toBe('pass');
    expect(notes(r)).toBe('Subscription option shown: “Subscribe & save 10%”.');
  });

  it('cannot tell when the own purchase area is missing and only another product offers one', async () => {
    const ctx = await context(builderProductPage({ purchaseControl: 'absent' }));
    const r = evaluate(subscribe, ctx);
    expect(r.status).toBe('not_detectable');
    expect(r.summary).toBe(
      'The page’s own purchase area was not found in the capture, and the only subscription offer (“Auto Subscription Price”) belongs to another product. Whether this product offers a subscription could not be determined.',
    );
  });

  it('still credits the page-builder product’s own subscription schedule', async () => {
    const r = evaluate(subscribe, await context(builderProductPage()));
    expect(r.status).toBe('pass');
    expect(notes(r)).toBe(
      'Subscription option shown: “Delivery every 30 Days. Cancel anytime. No fees.”.',
    );
  });
});

/*
 * Some themes put the price and the purchase options in a section of their own, apart from the
 * title and the buy form, and add an ordinary link to a sibling product there ("Prefer
 * chocolate?"). That link does not make the section the other product's card.
 */
describe('an ordinary link to another product inside the product’s own purchase details', () => {
  const chocolate = { handle: 'daily-protein-powder-chocolate', text: 'Prefer chocolate?' };
  const detailsPage = (options: ProductPageOptions) =>
    productPage({
      ...protein,
      price: '$59.00',
      compareAtPrice: '$79.00',
      subscriptionOffer: 'Subscribe &amp; save 10%',
      purchaseDetailsSection: true,
      ...options,
    });
  const ownPriceNotes =
    'Price shown: “$59.00” at 20px.\nOriginal price shown struck through: “$79.00”.';
  // With no saving badge, price clarity reads the subscription discount as the saving (as on main).
  const ownPriceAndOfferNotes = `${ownPriceNotes}\nSavings shown: “Subscribe & save 10%”.`;
  const ownership = (ctx: CheckContext) => {
    const page = ctx.page('product', 'mobile');
    if (!page) throw new Error('no product page');
    return (text: string) => {
      const el = page.textNodes({ includeChrome: true }).find((e) => e.text === text);
      if (!el) throw new Error(`no element “${text}”`);
      return belongsToOtherProduct(page, el);
    };
  };

  it.each([
    ['without a link', null],
    ['with a “Prefer chocolate?” link', chocolate],
  ])('keeps the section’s price, original price and subscription offer %s', async (_n, link) => {
    const ctx = await context(
      detailsPage({ alternativeLink: link, recommendationCard: null }),
      summary(5900, 7900),
    );
    const isOther = ownership(ctx);
    for (const text of ['$59.00', '$79.00', 'Subscribe & save 10%']) {
      expect(isOther(text), text).toBe(false);
    }
    const price = evaluate(priceClarity, ctx);
    expect(price.status).toBe('pass');
    expect(price.summary).toBe('Price, original price and savings are clear.');
    expect(notes(price)).toBe(ownPriceAndOfferNotes);
    const sub = evaluate(subscribe, ctx);
    expect(sub.status).toBe('pass');
    expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
  });

  it.each(['plain', 'dawn'] as const)(
    'keeps the section next to the flavour link and still excludes a %s recommendation card',
    async (kind) => {
      const ctx = await context(
        detailsPage({ alternativeLink: chocolate, recommendationCard: kind }),
        summary(5900, 7900),
      );
      const isOther = ownership(ctx);
      for (const text of ['$59.00', '$79.00', 'Subscribe & save 10%']) {
        expect(isOther(text), text).toBe(false);
      }
      for (const text of ['$59.99', 'Save 33%', 'Subscribe & save 15% on every order']) {
        expect(isOther(text), text).toBe(true);
      }
      const price = evaluate(priceClarity, ctx);
      expect(price.status).toBe('pass');
      expect(price.summary).toBe('Price, original price and savings are clear.');
      expect(notes(price)).toBe(ownPriceAndOfferNotes);
      const sub = evaluate(subscribe, ctx);
      expect(sub.status).toBe('pass');
      expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
    },
  );

  it('keeps a section that holds only the price and the link', async () => {
    const ctx = await context(
      detailsPage({
        alternativeLink: chocolate,
        subscriptionOffer: null,
        recommendationCard: 'plain',
      }),
      summary(5900, 7900),
    );
    const price = evaluate(priceClarity, ctx);
    expect(price.summary).toBe('Price issues: the saving (amount or %) is not shown.');
    expect(notes(price)).toBe(ownPriceNotes);
  });

  it('keeps the section without product data, next to a recommendation card', async () => {
    const ctx = await context(
      detailsPage({ alternativeLink: chocolate, recommendationCard: 'plain' }),
    );
    const isOther = ownership(ctx);
    expect(isOther('$59.00')).toBe(false);
    expect(isOther('$59.99')).toBe(true);
    const price = evaluate(priceClarity, ctx);
    expect(price.summary).toBe('Price, original price and savings are clear.');
    expect(notes(price)).toBe(ownPriceAndOfferNotes);
    expect(notes(evaluate(subscribe, ctx))).toBe(
      'Subscription option shown: “Subscribe & save 10%”.',
    );
  });
});

/*
 * A recommendation card can hold the other product's own subscription selector. A `selling_plan`
 * field says that some product has a subscription, not which one: its form or its place does. Here Vanilla Protein is sold once only and Chocolate Protein, in a card without a heading
 * or recommendation class names, has the selector.
 */
describe('a recommendation card with the other product’s selling_plan selector', () => {
  const vanillaPage = (options: ProductPageOptions) =>
    productPage({ ...protein, title: 'Vanilla Protein', price: '$49.00', ...options });
  const vanilla = { ...summary(4900, null), title: 'Vanilla Protein' };
  const mobile = (ctx: CheckContext) => {
    const page = ctx.page('product', 'mobile');
    if (!page) throw new Error('no product page');
    return page;
  };
  const replenishableNote =
    'The product looks replenishable (the page mentions “Protein”) but offers no subscribe & save option.';

  it.each([
    ['without visible subscription copy', null, replenishableNote],
    [
      'with visible “Subscribe & save 15%” copy',
      'Subscribe &amp; save 15%',
      `${replenishableNote}\nThe subscription offer “Subscribe & save 15%” belongs to another product shown on the page, so it was not counted.`,
    ],
  ])('does not give the audited product a subscription %s', async (_n, offer, expected) => {
    const ctx = await context(vanillaPage({ sellingPlanCard: { offer } }), vanilla);
    const page = mobile(ctx);
    const plans = page.select('[name="selling_plan"]');
    expect(plans).toHaveLength(1);
    for (const plan of plans) expect(belongsToOtherProduct(page, plan)).toBe(true);

    const sub = evaluate(subscribe, ctx);
    expect(sub.status).toBe('fail');
    expect(sub.summary).toBe('Replenishable product without a subscription option (hypothesis).');
    expect(notes(sub)).toBe(expected);

    // The card's struck-through $65.00 and “Save 20%” are not the audited product's either.
    const price = evaluate(priceClarity, ctx);
    expect(price.status).toBe('pass');
    expect(price.summary).toBe('Price is clear.');
    expect(notes(price)).toBe('Price shown: “$49.00” at 20px.');
  });

  it.each([
    ['in its form', {}],
    ['in a purchase-details section', { purchaseDetailsSection: true }],
    [
      'in a section with its price and a link to another flavour',
      {
        purchaseDetailsSection: true,
        alternativeLink: { handle: 'chocolate-protein', text: 'Prefer chocolate?' },
      },
    ],
    [
      'in a section with only a link to another flavour',
      {
        purchaseDetailsSection: 'offer',
        alternativeLink: { handle: 'chocolate-protein', text: 'Prefer chocolate?' },
      },
    ],
  ] as [string, ProductPageOptions][])(
    'still credits the audited product’s own subscription %s',
    async (_n, options) => {
      const ctx = await context(
        vanillaPage({
          subscriptionOffer: 'Subscribe &amp; save 10%',
          sellingPlanCard: { offer: 'Subscribe &amp; save 15%' },
          ...options,
        }),
        vanilla,
      );
      const page = mobile(ctx);
      const owners = page
        .select('[name="selling_plan"]')
        .map((e) => [e.tag, belongsToOtherProduct(page, e)]);
      expect(owners).toEqual([
        ['input', false],
        ['select', true],
      ]);
      const sub = evaluate(subscribe, ctx);
      expect(sub.status).toBe('pass');
      expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
      expect(notes(evaluate(priceClarity, ctx))).toContain('Price shown: “$49.00” at 20px.');
      expect(notes(evaluate(priceClarity, ctx))).not.toMatch(/\$65\.00|\$52\.00|Save 20%/);
    },
  );

  it('does not credit a card below it with only a link and the selector', async () => {
    for (const offer of [null, 'Subscribe &amp; save 15%']) {
      const ctx = await context(vanillaPage({ sellingPlanCard: { offer, bare: true } }), vanilla);
      const sub = evaluate(subscribe, ctx);
      expect(sub.status, String(offer)).toBe('fail');
      expect(notes(sub)).toContain(replenishableNote);
      expect(notes(evaluate(priceClarity, ctx))).toBe('Price shown: “$49.00” at 20px.');
    }
  });

  it('does not let the card hide a missing original price on a discounted product', async () => {
    const ctx = await context(vanillaPage({ sellingPlanCard: { offer: null } }), {
      ...vanilla,
      compareAtPrice: 5900,
    });
    const price = evaluate(priceClarity, ctx);
    expect(price.status).toBe('fail');
    expect(price.summary).toBe(
      'Price issues: the product is discounted but the original price is not shown.',
    );
    expect(notes(price)).toBe('Price shown: “$49.00” at 20px.');
  });

  it('still credits the audited product’s own selling plan when no offer copy is recognised', async () => {
    const ctx = await context(
      vanillaPage({ subscriptionOffer: 'Monthly', sellingPlanCard: { offer: null } }),
      vanilla,
    );
    const sub = evaluate(subscribe, ctx);
    expect(sub.status).toBe('pass');
    expect(notes(sub)).toBe(
      'The product form includes a Shopify selling plan (subscription) option.',
    );
    expect(sub.evidence[0]?.selector).toContain('#product-form-template');
  });
});

/*
 * An option that no form claims, next to a link to another product in the page's own purchase
 * area, could be either product's: a card's options and the page's own options beside a flavour
 * link have the same markup. The check then says what is missing instead of guessing.
 */
describe('a subscription option whose product the capture does not settle', () => {
  const flavourLink = { handle: 'chocolate-protein', text: 'Prefer chocolate?' };
  const vanillaContext = (options: ProductPageOptions) =>
    context(productPage({ ...protein, title: 'Vanilla Protein', price: '$49.00', ...options }), {
      ...summary(4900, null),
      title: 'Vanilla Protein',
    });
  const ownOptions: ProductPageOptions = {
    subscriptionOffer: 'Subscribe &amp; save 10%',
    purchaseDetailsSection: 'offer',
  };
  const unconnected = (quote: string) =>
    `A subscription option${quote} is shown next to a link to another product, and nothing in the capture connects it to this product’s purchase form. Whether it belongs to this product could not be determined.`;
  const othersOnly = (what: string) =>
    `The page’s own purchase area was not found in the capture, and the only subscription ${what} belongs to another product. Whether this product offers a subscription could not be determined.`;
  const expectUndecided = (ctx: CheckContext, summaryText: string) => {
    const sub = evaluate(subscribe, ctx);
    expect(sub.status).toBe('not_detectable');
    expect(sub.summary).toBe(summaryText);
    expect(sub.evidence).toEqual([]);
  };
  const expectOwnPriceOnly = (ctx: CheckContext) => {
    const price = evaluate(priceClarity, ctx);
    expect(price.status).toBe('pass');
    expect(notes(price)).toBe('Price shown: “$49.00” at 20px.');
  };

  it.each([
    ['text-only', null, { bare: true }, ''],
    ['text-only', 'Subscribe &amp; save 15%', { bare: true }, ' (“Subscribe & save 15%”)'],
    ['full', null, {}, ''],
    ['full', 'Subscribe &amp; save 15%', {}, ' (“Subscribe & save 15%”)'],
  ] as const)(
    'is not decided for a %s card in the product’s own column (copy: %s)',
    async (_n, offer, card, quote) => {
      const ctx = await vanillaContext({ sellingPlanCard: { offer, inColumn: true, ...card } });
      expectUndecided(ctx, unconnected(quote));
      expectOwnPriceOnly(ctx);
    },
  );

  it('is not decided when the link and the selector sit loose in the product’s own column', async () => {
    const html = productPage({ ...protein, price: '$49.00', shippingNote: 'SLOT' }).replace(
      '<p class="product__shipping-note">SLOT</p>',
      '<a href="/products/chocolate-protein">Chocolate Protein</a> <p>Subscribe &amp; save 15%</p> <select name="selling_plan"><option value="">One-time purchase</option><option value="690015">Monthly</option></select>',
    );
    const ctx = await context(html, summary(4900, null));
    expectUndecided(ctx, unconnected(' (“Subscribe & save 15%”)'));
  });

  it.each([
    ['a picture link', { ...flavourLink, picture: true }],
    ['a text link', flavourLink],
  ])('is not decided for own options that name no form beside %s', async (_n, alternativeLink) => {
    const ctx = await vanillaContext({ ...ownOptions, offerNamesForm: false, alternativeLink });
    expectUndecided(ctx, unconnected(' (“Subscribe & save 10%”)'));
    expectOwnPriceOnly(ctx);
  });

  it.each([
    ['name the product’s form, beside a picture link', { ...flavourLink, picture: true }, true],
    ['name the product’s form, beside a text link', flavourLink, true],
    ['name no form, with no other product beside them', null, false],
  ])('is the product’s own when the options %s', async (_n, alternativeLink, offerNamesForm) => {
    const ctx = await vanillaContext({ ...ownOptions, offerNamesForm, alternativeLink });
    const sub = evaluate(subscribe, ctx);
    expect(sub.status).toBe('pass');
    expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
    expect(notes(evaluate(priceClarity, ctx))).toContain('Price shown: “$49.00” at 20px.');
  });

  it('does not hold back a confirmed offer because another option is unclear', async () => {
    const ctx = await vanillaContext({
      subscriptionOffer: 'Subscribe &amp; save 10%',
      sellingPlanCard: { offer: 'Subscribe &amp; save 15%', bare: true, inColumn: true },
    });
    const sub = evaluate(subscribe, ctx);
    expect(sub.status).toBe('pass');
    expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
  });

  it.each([
    ['without copy', null, undefined, 'option on the page'],
    ['with copy', 'Subscribe &amp; save 15%', undefined, 'offer (“Subscribe & save 15%”)'],
    ['with its own add-to-cart button', null, 'button', 'option on the page'],
    ['with a quick-add form that names no product', null, 'form', 'option on the page'],
  ] as const)(
    'is not decided when the own purchase area is missing and only a card %s has a plan',
    async (_n, offer, addToCart, what) => {
      const ctx = await vanillaContext({
        purchaseForm: false,
        sellingPlanCard: { offer, ...(addToCart ? { addToCart } : {}) },
      });
      expectUndecided(ctx, othersOnly(what));
      expectOwnPriceOnly(ctx);
    },
  );

  const selector =
    '<select name="selling_plan"><option value="">One-time purchase</option><option value="690015">Monthly</option></select>';

  it('keeps own subscription copy next to a pack-size card that names another product', async () => {
    const html = productPage({ ...protein, price: '$49.00', shippingNote: 'SLOT' }).replace(
      '<p class="product__shipping-note">SLOT</p>',
      `<p>Subscribe &amp; save 10%</p>
       <div class="pack"><a href="/products/chocolate-protein">Chocolate Protein</a>
         <form method="post" action="/cart/add"><input type="hidden" name="product-id" value="4002">${selector}<button type="submit">Add to cart</button></form></div>`,
    );
    const sub = evaluate(subscribe, await context(html, summary(4900, null)));
    expect(sub.status).toBe('pass');
    expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
  });

  it('does not credit a headline above other products’ cards', async () => {
    const card = (handle: string) =>
      `<div><a href="/products/${handle}">${handle}</a> ${selector}</div>`;
    const html = productPage({ ...protein, price: '$49.00' }).replace(
      '</main>',
      `<section><h2>Subscribe &amp; save 15%</h2>${card('chocolate-protein')}${card('strawberry-protein')}</section></main>`,
    );
    const sub = evaluate(subscribe, await context(html, summary(4900, null)));
    expect(sub.status).toBe('fail');
    expect(notes(sub)).toContain(
      'The subscription offer “Subscribe & save 15%” belongs to another product shown on the page, so it was not counted.',
    );
  });

  it('is not decided when the own price is missing along with the purchase area', async () => {
    const html = productPage({
      ...protein,
      price: 'SLOT',
      purchaseForm: false,
      sellingPlanCard: { offer: null },
    }).replace('SLOT', '');
    expectUndecided(
      await context(html, summary(4900, null)),
      'The page’s own purchase area was not found in the capture, so the subscription option on the page could not be matched to this product. Whether this product offers a subscription could not be determined.',
    );
  });
});

/*
 * `/products/<handle>.js` lists the product's selling plans. They can settle an option the page
 * leaves open, because a field submits the id of the plan it offers. The limits of that data:
 * missing is unknown rather than "none", an app may not use Shopify's plans, and a plan can be a
 * pre-order.
 */
describe('a subscription option settled by the plans Shopify lists for the product', () => {
  const monthly = { id: '690001', name: 'Delivered monthly', recurring: true };
  const listing = (...plans: SellingPlans['plans']): SellingPlans => ({
    count: plans.length,
    plans,
  });
  const none = listing();
  const evaluateWith = async (
    options: ProductPageOptions | ((html: string) => string),
    sellingPlans: SellingPlans | undefined,
  ) => {
    const base: ProductPageOptions = { ...protein, title: 'Vanilla Protein', price: '$49.00' };
    const html =
      typeof options === 'function'
        ? options(productPage(base))
        : productPage({ ...base, ...options });
    const product = { ...summary(4900, null), title: 'Vanilla Protein', sellingPlans };
    return evaluate(subscribe, await context(html, product));
  };
  /** Vanilla's own options beside a picture link to Chocolate, naming no form. */
  const ownOptions: ProductPageOptions = {
    subscriptionOffer: 'Subscribe &amp; save 10%',
    purchaseDetailsSection: 'offer',
    offerNamesForm: false,
    alternativeLink: { handle: 'chocolate-protein', text: 'Prefer chocolate?', picture: true },
  };
  /** Chocolate's card in Vanilla's own column; its selector submits plan 690015. */
  const card = (extra: object = {}): ProductPageOptions => ({
    sellingPlanCard: { offer: 'Subscribe &amp; save 15%', bare: true, inColumn: true, ...extra },
  });
  const hypothesis = 'Replenishable product without a subscription option (hypothesis).';
  const notShown = 'This product has a subscription plan; no option for it is shown on the page.';
  const foreignOffer =
    'The subscription offer “Subscribe & save 15%” is for a plan that Shopify does not list for this product, so it was not counted.';

  it('credits options that submit a plan listed for the product', async () => {
    const sub = await evaluateWith(ownOptions, listing(monthly));
    expect(sub.status).toBe('pass');
    expect(sub.confidence).toBe(0.8);
    expect(notes(sub)).toBe(
      'Shopify lists a subscription plan for this product (“Delivered monthly”), and the purchase options on the page offer that plan: “Subscribe & save 10%”.',
    );
  });

  it('credits a listed plan without subscription copy, and the one-time radio beside it', async () => {
    const radios = (html: string) =>
      html.replace(
        '<product-form>',
        `<div><a href="/products/chocolate-protein">Chocolate</a>
          <label><input type="radio" name="selling_plan" value="" checked> Once</label>
          <label><input type="radio" name="selling_plan" value="690001"> Monthly</label></div><product-form>`,
      );
    const sub = await evaluateWith(radios, listing(monthly));
    expect(sub.status).toBe('pass');
    expect(notes(sub)).toBe(
      'Shopify lists a subscription plan for this product (“Delivered monthly”), and the purchase options on the page offer that plan.',
    );
    // When Shopify lists no plan, both radios are another product's: nothing stays unclear.
    const foreign = await evaluateWith(radios, none);
    expect(foreign.status).toBe('fail');
  });

  it.each([
    ['text-only', {}],
    ['full', { bare: false }],
  ])(
    'credits a plan both products share, in a %s card in the product’s own column',
    async (_n, extra) => {
      const sub = await evaluateWith(card({ planId: 690001, ...extra }), listing(monthly));
      expect(sub.status).toBe('pass');
      expect(notes(sub)).toContain('“Subscribe & save 15%”');
    },
  );

  it.each([
    ['text-only', {}],
    ['full', { bare: false }],
  ])('does not count a %s card’s plan that is not listed for the product', async (_n, extra) => {
    const without = await evaluateWith(card(extra), none);
    expect(without.status).toBe('fail');
    expect(without.summary).toBe(hypothesis);
    expect(without.confidence).toBeLessThan(0.7);
    expect(notes(without)).toContain(foreignOffer);

    const withOwnPlan = await evaluateWith(card(extra), listing(monthly));
    expect(withOwnPlan.status).toBe('warning');
    expect(withOwnPlan.summary).toBe(notShown);
    expect(notes(withOwnPlan)).toBe(
      `Shopify’s product data lists a subscription plan for this product (“Delivered monthly”), but no subscription option for it was visible on this page.\n${foreignOffer}`,
    );
  });

  it('never credits loose copy beside a plan that is not listed for the product', async () => {
    const loose = (html: string) =>
      html.replace(
        '<product-form>',
        `<div><a href="/products/chocolate-protein">Chocolate Protein</a></div>
         <p>Subscribe &amp; save 15%</p>
         <select name="selling_plan"><option value="">Once</option><option value="690015">Monthly</option></select><product-form>`,
      );
    for (const listed of [undefined, none, listing(monthly)]) {
      const sub = await evaluateWith(loose, listed);
      expect(sub.status, JSON.stringify(listed)).toBe('not_detectable');
      expect(sub.summary).toContain('Subscribe & save 15%');
    }
  });

  it('says so when the card’s unlisted plan has no copy', async () => {
    const sub = await evaluateWith(card({ offer: null }), none);
    expect(sub.status).toBe('fail');
    expect(notes(sub)).toContain(
      'The purchase options next to the link to another product are for a plan that Shopify does not list for this product, so they were not counted.',
    );
  });

  it.each([
    [
      'no plans are listed, as some apps do not use Shopify’s',
      none,
      'A subscription option (“Subscribe & save 10%”) is shown next to a link to another product. Shopify lists no plan for this product, but some subscription apps do not use Shopify’s plans, so whether the option is this product’s could not be determined.',
    ],
    [
      'a plan is listed',
      listing(monthly),
      'Shopify’s product data lists a subscription plan for this product (“Delivered monthly”). The option on the page (“Subscribe & save 10%”) is next to a link to another product, and nothing in the capture shows which of the two it belongs to.',
    ],
  ])('is not decided for an app’s own field when %s', async (_n, listed, text) => {
    for (const subscriptionField of ['properties[_autoship]', 'app_selling_plan_group']) {
      const sub = await evaluateWith({ ...ownOptions, subscriptionField }, listed);
      expect(sub.status, subscriptionField).toBe('not_detectable');
      expect(sub.summary, subscriptionField).toBe(text);
    }
  });

  it('settles nothing when the data is missing, cut short, or not about a subscription', async () => {
    const undecided =
      'is shown next to a link to another product, and nothing in the capture connects it to this product’s purchase form. Whether it belongs to this product could not be determined.';
    const cases: [string, ProductPageOptions, SellingPlans | undefined][] = [
      ['missing, own options', ownOptions, undefined],
      ['missing, card', card(), undefined],
      ['own plan is a pre-order', ownOptions, listing({ ...monthly, recurring: false })],
      ['own plan does not say', ownOptions, listing({ ...monthly, recurring: null })],
      ['list cut short', card(), { count: 60, plans: [{ ...monthly, recurring: false }] }],
      ['an id could not be read', card(), listing({ id: null, name: 'X', recurring: false })],
    ];
    for (const [name, options, listed] of cases) {
      const sub = await evaluateWith(options, listed);
      expect(sub.status, name).toBe('not_detectable');
      expect(sub.summary, name).toContain(undecided);
      expect(sub.evidence, name).toEqual([]);
    }
  });

  it('warns when a listed plan is not shown, whatever the product looks like', async () => {
    const protein = await evaluateWith({}, listing(monthly));
    const hoodie = await evaluateWith(
      { title: 'Blue Hoodie', description: '<p>A soft hoodie.</p>' },
      listing(monthly),
    );
    for (const sub of [protein, hoodie]) {
      expect(sub.status).toBe('warning');
      expect(sub.summary).toBe(notShown);
      expect(sub.confidence).toBe(0.6);
    }
  });

  it('does not judge a listed plan when the own purchase area is missing', async () => {
    const text =
      'Shopify’s product data lists a subscription plan for this product (“Delivered monthly”), but the page’s own purchase area was not found in the capture. Whether the page shows the option could not be determined.';
    for (const options of [{}, card(), card({ planId: 690001 })]) {
      const sub = await evaluateWith({ ...options, purchaseForm: false }, listing(monthly));
      expect(sub.status).toBe('not_detectable');
      expect(sub.summary).toBe(text);
    }
  });

  it('keeps the page’s own offer whatever Shopify lists', async () => {
    for (const listed of [
      undefined,
      none,
      listing(monthly),
      listing({ ...monthly, recurring: false }),
    ]) {
      const sub = await evaluateWith({ subscriptionOffer: 'Subscribe &amp; save 10%' }, listed);
      expect(sub.status).toBe('pass');
      expect(sub.confidence).toBe(1);
      expect(notes(sub)).toBe('Subscription option shown: “Subscribe & save 10%”.');
    }
  });

  it('keeps the results of a product without listed plans or options', async () => {
    expect(await evaluateWith({}, none)).toEqual(await evaluateWith({}, undefined));
  });

  it('does not take an empty plan field for a subscription when no plans are listed', async () => {
    const field = (html: string) =>
      html.replace(
        '<input type="hidden" name="id" value="123">',
        '<input type="hidden" name="id" value="123"><input type="hidden" name="selling_plan" value="">',
      );
    expect((await evaluateWith(field, none)).summary).toBe(hypothesis);
    // Without that data, or with a plan listed, an app's script may fill the field: as before.
    expect((await evaluateWith(field, undefined)).status).toBe('pass');
    expect((await evaluateWith(field, listing(monthly))).status).toBe('pass');
  });

  it('does not call a pre-order plan a subscription', async () => {
    const options = { subscriptionOffer: 'Pre-order, ships in May' };
    const sub = await evaluateWith(options, listing({ ...monthly, recurring: false }));
    expect(sub.status).toBe('not_detectable');
    expect(sub.summary).toContain('a single delivery, such as a pre-order');
    expect((await evaluateWith(options, undefined)).status).toBe('pass');
  });

  it('keeps summaries within their limit for the longest names', async () => {
    const long = { ...monthly, name: 'W'.repeat(100) };
    const offer = `Subscribe &amp; save ${'9'.repeat(150)}`;
    for (const [options, listed] of [
      [{ ...ownOptions, subscriptionOffer: offer, subscriptionField: 'app' }, listing(long)],
      [{ ...ownOptions, subscriptionOffer: offer, subscriptionField: 'app' }, none],
      [{ purchaseForm: false }, listing(long)],
    ] as [ProductPageOptions, SellingPlans][]) {
      const sub = await evaluateWith(options, listed);
      expect(sub.status).toBe('not_detectable');
      expect(sub.summary?.length).toBeLessThanOrEqual(300);
    }
  });
});
