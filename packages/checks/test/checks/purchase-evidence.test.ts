import { describe, expect, it } from 'vitest';
import type { CartState, CheckResult, OneTimeTrial, ProductSummary } from '@storelens/shared';
import priceClarity from '../../src/checks/pdp/pdp.price_clarity';
import subscribe, { RENEWAL_TERMS_ADVICE } from '../../src/checks/pdp/pdp.subscribe_and_save';
import { toFinding } from '../../src/index';
import {
  buildContext,
  captureFixture,
  contextFor,
  packPickerPage,
  storeChrome,
} from '../../src/testing/index';
import type { PackPickerPageOptions } from '../../src/testing/index';
import { evaluate, expectEvidence } from '../helpers';

/*
 * What a purchase button submits, what the page says about it and which price is quoted, on made-up
 * product pages. Every case states the result and the exact words that reach the report.
 */

const url = 'https://fixture.test/products/magnesium-glycinate';
const PLAN = '690030';
const monthly = { id: PLAN, name: 'Deliver every 30 days', recurring: true };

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

type CartLine = CartState['items'][number];
const line = (over: Partial<CartLine> = {}): CartLine => ({
  title: magnesium.title,
  price: 2895,
  quantity: 1,
  productId: 4100,
  variantId: 41001,
  handle: 'magnesium-glycinate',
  sellingPlan: monthly,
  ...over,
});

interface Visit {
  product?: Partial<ProductSummary>;
  /** What the cart held right after the test visit pressed the button. */
  cart?: CartLine[];
  cartHtml?: string;
  trial?: Partial<OneTimeTrial>;
}

async function judge(options: PackPickerPageOptions, visit: Visit = {}): Promise<CheckResult> {
  const product = await captureFixture(packPickerPage(options), {
    pageType: 'product',
    device: 'mobile',
    url,
    product: { ...magnesium, ...visit.product },
  });
  if (visit.trial) {
    product.oneTimeTrial = {
      label: 'One-time purchase',
      plansBefore: [PLAN],
      plansAfter: [PLAN],
      reacted: false,
      ...visit.trial,
    };
  }
  const pages = [product];
  if (visit.cart) {
    pages.push(
      await captureFixture(visit.cartHtml ?? storeChrome('<h1>Your cart</h1>'), {
        pageType: 'cart_drawer',
        device: 'mobile',
        url,
        drawerOpened: true,
        cart: {
          itemCount: visit.cart.length,
          totalPrice: 2895,
          currency: 'USD',
          items: visit.cart,
        },
      }),
    );
  }
  const res = evaluate(subscribe, buildContext(pages));
  expectEvidence(res);
  return res;
}

const notes = (res: CheckResult) => res.evidence.map((e) => e.note);
const submits =
  '“Add to cart” submits the plan “Deliver every 30 days”, which Shopify’s product data lists with recurring deliveries';

describe('a button that submits a subscription next to words about a one-time purchase', () => {
  it.each(['One-time purchase', 'One-time purchase. No subscription.', 'No subscription needed'])(
    'fails when “%s” is only text',
    async (text) => {
      const res = await judge({ noteAboveButton: text });
      expect(res.status).toBe('fail');
      expect(res.summary).toBe(
        'The page says one-time purchase, but Add to cart starts a subscription.',
      );
      expect(notes(res)).toEqual([
        `${submits}. Nothing visible around the button says that the order repeats.`,
        `The page says “${text}” as plain text. It is not an option that shoppers can select.`,
      ]);
      expect(res.evidence.map((e) => e.text)).toEqual(['Add to cart', text]);
    },
  );

  it('is more certain once a tap on the text changed nothing', async () => {
    const read = await judge({ noteAboveButton: 'One-time purchase' });
    const tapped = await judge({ noteAboveButton: 'One-time purchase' }, { trial: {} });
    expect(tapped.status).toBe('fail');
    expect(tapped.confidence).toBeGreaterThan(read.confidence);
    expect(notes(tapped)[1]).toBe(
      'The page says “One-time purchase”, but it is not an option: tapping it changed nothing, and the form still held the plan.',
    );
  });

  it('does not credit a tap on other words further down the page', async () => {
    const res = await judge(
      { noteAboveButton: 'One-time purchase' },
      { trial: { label: 'Order once, then decide', reacted: true } },
    );
    expect(res.status).toBe('fail');
    expect(notes(res)[1]).toContain('as plain text');
  });

  // The shopper opens a page on the subscription and chooses one-time purchase before adding.
  it.each(['radio', 'div', 'select'] as const)(
    'passes a %s switch that removes the plan',
    async (markup) => {
      const res = await judge(
        { buyingOptions: { script: 'works', markup, selected: 'plan' } },
        {
          trial: { plansAfter: [''], selected: false, reacted: markup === 'div' },
          cart: [line()],
        },
      );
      expect(res.status).toBe('pass');
      expect(res.summary).toBe('Shoppers can switch from the subscription to a one-time purchase.');
      expect(notes(res)).toEqual([
        '“Add to cart” submits the plan “Deliver every 30 days” until a shopper picks “One-time purchase”. When our test visit picked it, the form no longer held a plan.',
      ]);
      expect(res.evidence[0]?.text).toContain('One-time purchase');
    },
  );

  it.each([
    ['a radio button nobody tried', { buyingOptions: { script: 'works' } }, {}],
    ['a scripted box nobody tried', { buyingOptions: { script: 'works', markup: 'div' } }, {}],
    [
      'a radio button that left the form unchanged',
      { buyingOptions: { script: 'broken' } },
      { trial: {} },
    ],
    [
      'a box that reacted but left the form unchanged',
      { buyingOptions: { script: 'broken', markup: 'div' } },
      { trial: { reacted: true } },
    ],
  ] as [string, PackPickerPageOptions, Visit][])(
    'neither passes nor fails %s',
    async (_case, options, visit) => {
      const res = await judge(options, visit);
      expect(res.status).toBe('not_detectable');
      expect(res.summary).toContain('“One-time purchase”');
    },
  );

  it('fails a scripted box that does nothing at all', async () => {
    const res = await judge(
      { buyingOptions: { script: 'broken', markup: 'div' } },
      { trial: { reacted: false } },
    );
    expect(res.status).toBe('fail');
    expect(notes(res)[1]).toContain('tapping it changed nothing');
  });

  it('fails when one-time purchase is the selected option and the cart holds the plan', async () => {
    const selected = { buyingOptions: { script: 'broken', selected: 'one-time' } } as const;
    const res = await judge(selected, { cart: [line()] });
    expect(res.status).toBe('fail');
    expect(res.summary).toBe(
      'One-time purchase is selected, but Add to cart starts a subscription.',
    );
    expect(notes(res)).toEqual([
      `${submits}, while the selected option says “One-time purchase”.`,
      'The option selected when the page opens: “One-time purchase”.',
      'After our test visit pressed the button with the page’s default selection, the cart held 1 × “Magnesium Glycinate 400 mg” on the plan “Deliver every 30 days”.',
    ]);
    // Without the cart, the form and the selection contradict each other and nothing settles it.
    expect((await judge(selected)).status).toBe('not_detectable');
  });

  describe('when one-time purchase is selected as the page opens and a second tap clears the plan', () => {
    const selected = { buyingOptions: { script: 'works', selected: 'one-time' } } as const;
    const cleared = { plansAfter: [''], selected: true };

    it.each(['radio', 'div', 'select'] as const)(
      'fails a %s on the cart that the first press filled',
      async (markup) => {
        const options = { buyingOptions: { ...selected.buyingOptions, markup } };
        const res = await judge(options, { cart: [line()], trial: cleared });
        expect(res.status).toBe('fail');
        expect(res.summary).toBe(
          'One-time purchase is selected, but Add to cart starts a subscription.',
        );
        expect(notes(res)).toEqual([
          `${submits}, while the selected option says “One-time purchase”.`,
          'The option selected when the page opens: “One-time purchase”. Tapping it again removed the plan, but shoppers have no reason to tap an option that is already selected.',
          'After our test visit pressed the button with the page’s default selection, the cart held 1 × “Magnesium Glycinate 400 mg” on the plan “Deliver every 30 days”.',
        ]);
        expect(res.advice).toEqual(RENEWAL_TERMS_ADVICE);
      },
    );

    it('reads the selection of a radio button from the page itself', async () => {
      const res = await judge(selected, { cart: [line()], trial: { plansAfter: [''] } });
      expect(res.status).toBe('fail');
    });

    it('fails when the option is too far from the button for the page’s text to show it', async () => {
      const res = await judge({}, { cart: [line()], trial: cleared });
      expect(res.status).toBe('fail');
      expect(notes(res)[1]).toContain(
        'The option selected when the page opens: “One-time purchase”.',
      );
    });

    it('does not guess when the plan is not known to recur', async () => {
      const unnamed = { product: { sellingPlans: undefined } };
      const res = await judge(selected, { ...unnamed, trial: cleared });
      expect(res.status).toBe('not_detectable');
      // The cart names the plan, which settles it.
      expect((await judge(selected, { ...unnamed, cart: [line()], trial: cleared })).status).toBe(
        'fail',
      );
    });

    it.each([
      ['the cart was not read', undefined],
      ['the cart holds another product on the plan', [line({ productId: 9, handle: 'zinc' })]],
      [
        'the cart holds the product on another plan',
        [line({ sellingPlan: { id: '690099', name: 'Deliver every 90 days', recurring: true } })],
      ],
    ])('settles nothing when %s', async (_case, cart) => {
      const res = await judge(selected, { cart, trial: cleared });
      expect(res.status).toBe('not_detectable');
    });

    it('does not report a press that added the product without a plan', async () => {
      const res = await judge(selected, { cart: [line({ sellingPlan: null })], trial: cleared });
      expect(res.status).toBe('not_detectable');
    });
  });
});

describe('a subscription that the page states', () => {
  it.each([
    [
      'Subscription: $28.95 today, then $28.95 every 30 days. Cancel anytime.',
      'Subscription: $28.95 today, then $28.95 every 30 days.',
    ],
    [
      'Sold by subscription only, no one-time purchase.',
      'Sold by subscription only, no one-time purchase.',
    ],
  ])('passes “%s” next to the button and quotes it', async (text, quoted) => {
    const res = await judge({ noteAboveButton: text }, { cart: [line()] });
    expect(res.status).toBe('pass');
    expect(res.summary).toBe('The subscription is stated next to the purchase button.');
    expect(notes(res)).toEqual([
      `The purchase area says “${quoted}”, and “Add to cart” submits the plan “Deliver every 30 days”.`,
    ]);
    expect(res.advice).toBeUndefined();
  });
});

describe('a capture that does not settle what the button starts', () => {
  it('does not guess when Shopify does not say that the plan recurs', async () => {
    const res = await judge({}, { product: { sellingPlans: undefined } });
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toContain('could not be determined');
  });

  it('takes the cart’s word for it when the cart names the same plan', async () => {
    const res = await judge({}, { product: { sellingPlans: undefined }, cart: [line()] });
    expect(res.status).toBe('fail');
  });

  it('does not report a subscription the button did not put in the cart', async () => {
    const res = await judge({}, { cart: [line({ sellingPlan: null })] });
    expect(res.status).toBe('not_detectable');
    expect(res.summary).toContain('put the product in the cart without one');
  });
});

describe('what the cart proves', () => {
  const cited = (res: CheckResult) => notes(res).filter((n) => n.includes('the cart held'));

  it('cites the line with this product on this plan, and only what the cart page shows', async () => {
    const hidden = await judge({}, { cart: [line()] });
    expect(cited(hidden)).toHaveLength(1);
    expect(hidden.evidence.at(-1)?.text).toBeUndefined();
    const shown = await judge(
      {},
      { cart: [line()], cartHtml: storeChrome('<h1>Your cart</h1><p>Deliver every 30 days</p>') },
    );
    expect(shown.evidence.at(-1)).toMatchObject({ kind: 'text', text: 'Deliver every 30 days' });
  });

  it.each([
    [
      'another product is on that plan',
      [line({ productId: 9001, title: 'Zinc 25 mg', handle: 'zinc' })],
    ],
    [
      'this product is on another plan',
      [line({ sellingPlan: { ...monthly, id: '690090', name: 'Deliver every 90 days' } })],
    ],
    ['the plan was not read', [line({ sellingPlan: undefined })]],
  ] as [string, CartLine[]][])('cites nothing when %s', async (_case, cart) => {
    const res = await judge(
      {},
      {
        cart,
        cartHtml: storeChrome('<h1>Your cart</h1><p>Zinc 25 mg</p><p>Deliver every 30 days</p>'),
      },
    );
    expect(res.status).toBe('fail');
    expect(cited(res)).toEqual([]);
  });
});

describe('advice for a hidden renewal', () => {
  it('explains the amount due today, the renewal charge and the interval', async () => {
    const finding = toFinding(subscribe.meta, await judge({}), { themeName: 'Private label' });
    expect(finding.title).toBe('Subscription price and renewal are shown before Add to cart');
    expect(finding.whyItMatters).toBe(RENEWAL_TERMS_ADVICE.whyItMatters);
    const guide = [finding.fixGuide.what, ...finding.fixGuide.steps].join('\n');
    expect(guide).toContain('amount due today');
    expect(guide).toContain('renewal charge');
    expect(guide).toMatch(/interval/);
    expect(guide).toContain('The plan the button submits now is “Deliver every 30 days”.');
    // Nothing about launching subscriptions, and no theme name.
    expect(guide).not.toMatch(/Install a subscription app|Create a plan|Private label|\{\{/);
  });

  it('keeps the standard advice for a product without a subscription', async () => {
    const res = await judge({ planField: 'none' }, { product: { sellingPlans: undefined } });
    expect(res.status).toBe('fail');
    const finding = toFinding(subscribe.meta, res, {});
    expect(finding.title).toBe(subscribe.title);
    expect(finding.fixGuide.steps.join(' ')).toContain('Create a plan');
  });
});

describe('pdp.price_clarity: which amount is the price', () => {
  const alpha: ProductSummary = {
    ...magnesium,
    id: 5200,
    handle: 'alpha-complex',
    title: 'Alpha Complex 600 mg',
    price: 2995,
    compareAtPrice: null,
    sellingPlans: undefined,
  };
  const price = async (
    html: string,
    product: Partial<ProductSummary> | null = {},
  ): Promise<CheckResult> => {
    const page = storeChrome(
      `<h1 style="font-size:24px">Alpha Complex 600 mg</h1>${html}<form method="post" action="/cart/add"><input type="hidden" name="id" value="1"><button type="submit" class="btn-primary">Add to cart</button></form>`,
      { shopifyProductId: 5200 },
    );
    const ctx = await contextFor(page, 'product', {
      devices: ['mobile'],
      url: 'https://fixture.test/products/alpha-complex',
      ...(product ? { product: { ...alpha, ...product } } : {}),
    });
    const res = evaluate(priceClarity, ctx);
    expectEvidence(res);
    return res;
  };
  const el = (text: string, size: number, cls = 'x') =>
    `<div class="${cls}" style="font-size:${size}px">${text}</div>`;

  it.each([
    ['a daily price in .product-price', el('$0.97/day', 22, 'product-price') + el('$29.95', 18)],
    [
      'a daily price split over two elements',
      el('<span>$0.97</span><span>/day</span>', 22, 'product-price') + el('$29.95', 18),
    ],
    ['a larger daily price without a known name', el('$0.97/day', 30) + el('$29.95', 18)],
    ['a larger saving', el('SAVE $10', 30, 'product-price') + el('$29.95', 18)],
    ['a shipping threshold', el('Free shipping over $50', 30, 'product-price') + el('$29.95', 18)],
    ['a price per bottle', el('$9.98/bottle', 22, 'product-price') + el('$29.95', 18)],
  ])('quotes the price and not %s', async (_case, html) => {
    for (const product of [{}, null]) {
      const res = await price(html, product);
      expect(res.status).toBe('pass');
      expect(res.summary).toBe('Price is clear.');
      expect(notes(res)[0]).toBe('Price shown: “$29.95” at 18px.');
      expect(res.evidence[0]?.text).toBe('$29.95');
    }
  });

  it('quotes the price and not a larger crossed-out one in the price element', async () => {
    const res = await price(el('<s>$40.00</s>', 30, 'product-price') + el('$29.95', 18), {
      compareAtPrice: 4000,
    });
    // The saving is not stated, which stays a warning.
    expect(res.status).toBe('warning');
    expect(notes(res)).toEqual([
      'Price shown: “$29.95” at 18px.',
      'Original price shown struck through: “$40.00”.',
    ]);
  });

  it('reads the price beside a daily price in the same element', async () => {
    const res = await price(el('<span>$29.95</span> <span>$0.97/day</span>', 20, 'product-price'));
    expect(res.status).toBe('pass');
    expect(notes(res)).toEqual(['Price shown: “$29.95” at 20px.']);
  });

  it('fails when only a unit price is visible', async () => {
    const res = await price(el('$0.97/day', 22, 'product-price'));
    expect(res.status).toBe('fail');
    expect(res.summary).toBe('Only a unit price is shown, not what the product costs.');
    expect(notes(res)).toEqual([
      'The only price shown is per unit: “$0.97/day”. What the product costs in total was not found.',
    ]);
    expect(res.evidence[0]?.text).toBe('$0.97/day');
  });

  it('warns when the full price is only in a paragraph', async () => {
    const res = await price(
      el('$0.97/day', 22, 'product-price') +
        '<p>Each bag holds thirty days of capsules and costs $29.95, which we charge once your order leaves our warehouse in the morning.</p>',
    );
    expect(res.status).toBe('warning');
    expect(notes(res)).toEqual([
      'The price “$29.95” appears only inside other text, not as a price of its own.',
      'The price that stands out is per unit: “$0.97/day”.',
    ]);
  });

  it.each([
    [
      'a saving',
      el('SAVE $10', 22),
      'The only amount shown is “SAVE $10”, which is not what the product costs.',
    ],
    [
      'the old price',
      el('<s>$40.00</s>', 22, 'product-price'),
      'The only amount shown is “$40.00”, which is crossed out.',
    ],
  ])('finds no price when the page shows only %s', async (_case, html, note) => {
    const res = await price(html);
    expect(res.status).toBe('fail');
    expect(res.summary).toBe('Price not found.');
    expect(notes(res)).toEqual([`No current price was found. ${note}`]);
  });

  it('keeps reading a sale in Dawn’s markup', async () => {
    const res = await price(
      '<div class="price price--on-sale"><div class="price__sale"><s class="price-item price-item--regular">$40.00</s> <span class="price-item price-item--sale" style="font-size:20px">$29.95</span></div></div><span class="badge">Save 25%</span>',
      { compareAtPrice: 4000 },
    );
    expect(res.status).toBe('pass');
    expect(notes(res)).toEqual([
      'Price shown: “$29.95” at 20px.',
      'Original price shown struck through: “$40.00”.',
      'Savings shown: “Save 25%”.',
    ]);
  });

  it('does not call the only price an old one because of its class name', async () => {
    const res = await price(el('$29.95', 20, 'product-price regular-price'));
    expect(res.status).toBe('pass');
    expect(notes(res)).toEqual(['Price shown: “$29.95” at 20px.']);
  });

  it.each([
    '29.95',
    '৳ 1,200',
    '1 200,00 Kč',
    '29,95 €',
    '1.299,00 TL',
    'RM 99',
    'R 1,299',
    '12 900 Ft',
    '299,-',
    'ab 29,95',
    'From 1200 MAD',
    '29,95*',
    'CHF 1’299.00',
    'S/ 49.90',
    '$29.95 delivery included',
    '$29.95 · Free shipping',
  ])('accepts “%s” in a price element', async (text) => {
    const res = await price(el(text, 20, 'product-price'), null);
    expect(res.status).toBe('pass');
    expect(notes(res)).toEqual([`Price shown: “${text}” at 20px.`]);
  });

  it.each([
    ['29,95 inkl. MwSt.', 2995],
    ['1 200 000 soʻm bilan', 120_000_000],
  ])('accepts the product’s own price next to other words: “%s”', async (text, cents) => {
    const res = await price(el(text, 20, 'product-price'), { price: cents });
    expect(res.status).toBe('pass');
    expect(notes(res)).toEqual([`Price shown: “${text}” at 20px.`]);
    // Without the product's data, nothing says that the number is a price.
    expect((await price(el(text, 20, 'product-price'), null)).status).toBe('fail');
  });

  const notThePrice = [
    'Ships in 2 days',
    '2 days',
    '2 DAY SHIPPING',
    'Lieferung in 3 Tagen',
    'Order within 5 hrs',
    'Arrives 12.12.2026',
    '12.12.2026',
    '2 L',
    'Pack of 3',
    'Delivery $4.95',
    'Shipping: $4.95',
    '4 interest-free payments of $7.49',
  ];

  it.each(notThePrice)('finds no price when the price element says only “%s”', async (text) => {
    // A round price of 2 is not read into "2 days" either.
    for (const product of [{}, { price: 200 }, null]) {
      const res = await price(el(text, 22, 'product-price'), product);
      expect(res.status).toBe('fail');
      expect(res.summary).toBe('Price not found.');
      expect(notes(res)).toEqual([
        text.includes('$')
          ? `No current price was found. The only amount shown is “${text}”, which is not what the product costs.`
          : 'No price was found near the product title.',
      ]);
    }
  });

  it.each(notThePrice)('quotes the price and not “%s” in the price element', async (text) => {
    for (const product of [{}, null]) {
      const res = await price(el(text, 22, 'product-price') + el('$29.95', 18), product);
      expect(res.status).toBe('pass');
      expect(notes(res)).toEqual(['Price shown: “$29.95” at 18px.']);
      expect(res.evidence[0]?.text).toBe('$29.95');
    }
  });

  it('accepts the price of one container as the price of one container', async () => {
    const res = await price(el('$29.95/bottle', 20, 'product-price'));
    expect(res.status).toBe('pass');
    expect(notes(res)).toEqual(['Price shown: “$29.95/bottle” at 20px.']);
  });
});
