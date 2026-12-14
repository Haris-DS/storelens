import { describe, expect, it } from 'vitest';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import subscribe from '../../src/checks/pdp/pdp.subscribe_and_save';
import { builderProductPage, contextFor, productPage } from '../../src/testing/index';
import type { ProductPageOptions } from '../../src/testing/index';
import type { CheckContext } from '../../src/index';
import type { ProductSummary } from '@storelens/shared';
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
