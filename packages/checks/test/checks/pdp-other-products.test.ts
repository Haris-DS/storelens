import { describe, expect, it } from 'vitest';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import subscribe from '../../src/checks/pdp/pdp.subscribe_and_save';
import { builderProductPage, contextFor, productPage } from '../../src/testing/index';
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
