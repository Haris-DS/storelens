import { defineCheck, result } from '../../define-check';

/** Visible copy of a subscribe-and-save option (Shopify selling plans or a subscription app). */
const SUBSCRIBE_RE =
  /\b(subscribe\s*(?:&|and)\s*save|subscribe\s+and\s+get|subscription\s+(?:price|option)|deliver(?:ed|y)?\s+every\s+\d|every\s+\d+\s+(?:days?|weeks?|months?)|auto-?ship|auto-?replenish)\b/i;

/**
 * Words that suggest a replenishable product. Subscriptions only make sense when shoppers
 * reorder, so the check stays silent for apparel, furniture and other one-off purchases.
 */
const REPLENISHABLE_RE =
  /\b(refills?|supplements?|capsules?|vitamins?|protein|collagen|servings?|coffee|tea|pods?|shampoo|conditioner|serum|moisturi[sz]er|cleanser|skincare|deodorant|toothpaste|razor blades?|pet food|dog food|cat food|treats|detergent|filters?|contact lenses|diapers|wipes|\d+\s?(?:ml|oz|fl\.? oz|g|kg|lbs?)\b)/i;

export default defineCheck({
  id: 'pdp.subscribe_and_save',
  category: 'aov_levers',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['shopify'],
  tags: ['aov'],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Replenishable products offer subscribe & save',
  whyItMatters:
    'For products people run out of, a subscribe-and-save option turns a one-off order into repeat revenue and gives shoppers a reason to buy today (a lower price).',
  fixGuide: {
    what: 'Offer a “Subscribe & save” purchase option next to “One-time purchase” on products customers reorder, with the saving and delivery frequency shown.',
    why: 'Subscriptions raise customer lifetime value and make revenue predictable. Shopify supports them natively through selling plans, which a subscription app manages for you.',
    steps: [
      'Confirm which products are reordered (Analytics → Reports → Customers over time, or a returning-customer report per product).',
      'Install a subscription app that uses Shopify’s native selling plans (Settings → Apps and sales channels → Shopify App Store, category: subscriptions).',
      'Create a plan: e.g. every 30 / 60 days, 10–15% off, cancel anytime.',
      'Add the app’s purchase-options block to the product template (Online Store → Themes → Customize → Products → Default product → Add block), directly above the Buy buttons ({{themeName}}).',
      'Show the subscription price, the saving and “Cancel or skip anytime” in the option label.',
      'Place a test order to confirm the plan appears in checkout and the customer portal works.',
    ],
    freeOption:
      'Several subscription apps have free plans; Shopify’s own Subscriptions app is free for basic plans.',
    appOption: 'A subscription app (category: subscriptions) built on Shopify selling plans.',
    measure:
      'Share of orders that are subscriptions, returning-customer rate and customer lifetime value (Shopify Analytics and the app’s reports).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const sellingPlan = page.select('[name="selling_plan"], [name*="selling_plan"]')[0];
    const offer = page.elements.find(
      (e) => e.visible && e.text.length >= 6 && e.text.length <= 200 && SUBSCRIBE_RE.test(e.text),
    );
    const apps = ctx.appsIn('subscriptions');

    const hit = offer ?? sellingPlan;
    if (hit) {
      return result.pass(
        [
          page.evidenceFor(
            hit,
            offer
              ? `Subscription option shown: “${offer.text.slice(0, 100)}”.`
              : 'The product form includes a Shopify selling plan (subscription) option.',
          ),
        ],
        { summary: 'Subscribe & save is offered on the product page.' },
      );
    }

    const replenishable = REPLENISHABLE_RE.exec(page.bodyText);
    if (apps.length > 0) {
      return result.warning(
        [
          page.evidenceMissing(
            `A subscription app (${apps.map((a) => a.name).join(', ')}) is installed, but no subscription option was visible on this product page.`,
          ),
        ],
        {
          summary: 'Subscription app installed; no option shown on this product.',
          confidence: 0.6,
        },
      );
    }
    if (!replenishable) {
      return result.notDetectable(
        'This product does not look like something customers reorder, so subscriptions were not assessed.',
      );
    }
    return result.fail(
      [
        page.evidenceMissing(
          `The product looks replenishable (the page mentions “${replenishable[0]}”) but offers no subscribe & save option.`,
        ),
      ],
      {
        summary: 'Replenishable product without a subscription option (hypothesis).',
        confidence: 0.55,
      },
    );
  },
});
