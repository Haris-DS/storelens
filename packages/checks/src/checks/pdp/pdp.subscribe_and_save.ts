import { defineCheck, result } from '../../define-check';
import {
  hasOwnPurchaseArea,
  isEmptySellingPlanField,
  listedPlans,
  ownProductText,
  settledByListedPlans,
  subscriptionOwner,
  unannouncedPlan,
  type OfferOwner,
} from '../../lib/shopify';
import { clip } from '../../lib/text';

/** Visible copy of a subscribe-and-save option (Shopify selling plans or a subscription app). */
const SUBSCRIBE_RE =
  /\b(subscribe\s*(?:&|and)\s*save|subscribe\s+and\s+get|subscription\s+(?:price|option)|deliver(?:ed|y)?\s+every\s+\d|every\s+\d+\s+(?:days?|weeks?|months?)|auto-?ship|auto-?replenish)\b/i;

/**
 * Words that suggest a replenishable product. Subscriptions only make sense when shoppers
 * reorder, so the check stays silent for apparel, furniture and other one-off purchases.
 */
const REPLENISHABLE_RE =
  /\b(refills?|supplements?|capsules?|vitamins?|protein|collagen|servings?|coffee|tea|pods?|shampoo|conditioner|serum|moisturi[sz]er|cleanser|skincare|deodorant|toothpaste|razor blades?|pet food|dog food|cat food|treats|detergent|filters?|contact lenses|diapers|wipes|\d+\s?(?:ml|oz|fl\.? oz|g|kg|lbs?)\b)/i;

/** Page text quoted in a summary, which holds at most 300 characters. */
const quoted = (text: string): string => `“${clip(text, 30).slice(0, 40)}”`;
/** A plan's name in brackets, when it has one. */
const named = (name: string | undefined): string => (name ? ` (${quoted(name)})` : '');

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
  version: 4,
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
      'Show the subscription price, the saving, the delivery frequency and “Cancel or skip anytime” in the option label, with the one-time choice next to it, so nobody starts a subscription without seeing it.',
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

    // A subscription the shopper never chose is a problem, not an offer.
    const hidden = unannouncedPlan(page);
    if (hidden) {
      const plan = hidden.name ? `the plan “${clip(hidden.name, 60)}”` : 'a subscription plan';
      const evidence = [
        page.evidenceFor(
          hidden.button,
          `“${clip(hidden.button.text || hidden.button.ariaLabel || 'Add to cart', 40)}” submits ${plan}, which Shopify’s product data lists with recurring deliveries. Nothing visible around the button says so or offers a one-time purchase.`,
        ),
      ];
      if (hidden.mention) {
        const { text, el } = hidden.mention;
        const note = `“${clip(text, 100)}”`;
        const gap = el ? Math.round(el.box.y - (hidden.button.box.y + hidden.button.box.h)) : 0;
        evidence.push(
          el && page.inChrome(el)
            ? page.evidenceFor(
                el,
                `The page mentions it only in the site’s header or footer: ${note}.`,
              )
            : el
              ? page.evidenceFor(
                  el,
                  `The first mention on the page is ${note}, ${Math.abs(gap)}px ${gap >= 0 ? 'below' : 'above'} the button.`,
                )
              : page.evidenceText(text, `The page mentions it away from the button: ${note}.`),
        );
      }
      const name = hidden.name;
      const cart = [ctx.page('cart_drawer', page.device), ctx.page('cart', page.device)].find(
        (p) => name && p?.bodyText.toLowerCase().includes(name.toLowerCase()),
      );
      if (cart && name) {
        evidence.push(
          cart.evidenceText(
            name,
            `After our test visit added the product, the cart lists it as “${clip(name, 60)}”.`,
          ),
        );
      }
      return result.fail(evidence, {
        summary: 'Add to cart starts a subscription that the purchase area does not mention.',
        confidence: 0.9,
      });
    }

    // What Shopify's own product data says about this product's plans, when it was captured.
    const listed = listedPlans(page);

    // Offers in recommendation, related or pack-size cards are other products' offers.
    const plans = page.select('[name="selling_plan"], [name*="selling_plan"]');
    const owned =
      (owner: OfferOwner) =>
      (e: (typeof page.elements)[number]): boolean =>
        subscriptionOwner(page, e) === owner;
    // A product form can hold an empty selling-plan field whether or not the product has plans. It
    // offers nothing when Shopify lists none.
    const ownPlans = plans.filter(
      (p) => owned('own')(p) && !(listed.kind === 'none' && isEmptySellingPlanField(page, p)),
    );
    // The most specific matching text: a wrapper whose (cut-off) text also holds the phrase, such
    // as the product column around a recommendation card, never takes the credit.
    const matches = page.elements.filter(
      (e) => e.visible && e.text.length >= 6 && e.text.length <= 200 && SUBSCRIBE_RE.test(e.text),
    );
    const offers = matches.filter(
      (m) => !matches.some((o) => o !== m && page.ancestorsOf(o).some((a) => a.idx === m.idx)),
    );
    const ownOffers = offers.filter(owned('own'));
    const apps = ctx.appsIn('subscriptions');

    // What the page itself ties to the product comes before what only its listed plans do.
    const byListing = (e: (typeof page.elements)[number]): boolean =>
      settledByListedPlans(page, e) !== undefined;
    const offer = ownOffers.find((e) => !byListing(e));
    const hit = offer ?? ownPlans.find((e) => !byListing(e));
    if (hit && !offer && listed.kind === 'one_off') {
      return result.notDetectable(
        'Shopify’s product data marks every purchase plan of this product as a single delivery, such as a pre-order, and no subscription wording was found with it. Whether this product offers a subscription could not be determined.',
      );
    }
    if (hit) {
      return result.pass(
        [
          page.evidenceFor(
            hit,
            offer
              ? `Subscription option shown: “${clip(offer.text, 100)}”.`
              : 'The product form includes a Shopify selling plan (subscription) option.',
          ),
        ],
        { summary: 'Subscribe & save is offered on the product page.' },
      );
    }

    const listedHit = ownOffers[0] ?? ownPlans[0];
    if (listedHit) {
      const plan = named(settledByListedPlans(page, listedHit)?.planName);
      return result.pass(
        [
          page.evidenceFor(
            listedHit,
            `Shopify lists a subscription plan for this product${plan}, and the purchase options on the page offer that plan${ownOffers[0] ? `: “${clip(ownOffers[0].text, 100)}”` : ''}.`,
          ),
        ],
        { summary: 'Subscribe & save is offered on the product page.', confidence: 0.8 },
      );
    }

    // An option that could be this product's or another's says nothing certain about either, so it
    // is neither credited nor used to report a missing subscription.
    const unclearOffer = offers.find(owned('unclear'));
    const otherOffer = offers.find(owned('other'));
    const unclearPlan = plans.some(owned('unclear'));
    if (listed.kind === 'subscription') {
      const hasPlan = `Shopify’s product data lists a subscription plan for this product${named(listed.name)}`;
      if (!hasOwnPurchaseArea(page)) {
        return result.notDetectable(
          `${hasPlan}, but the page’s own purchase area was not found in the capture. Whether the page shows the option could not be determined.`,
        );
      }
      if (unclearOffer || unclearPlan) {
        return result.notDetectable(
          `${hasPlan}. The option on the page${unclearOffer ? ` (${quoted(unclearOffer.text)})` : ''} is next to a link to another product, and nothing in the capture shows which of the two it belongs to.`,
        );
      }
    } else if (!hasOwnPurchaseArea(page)) {
      if (unclearOffer || unclearPlan) {
        return result.notDetectable(
          `The page’s own purchase area was not found in the capture, so the subscription option on the page${unclearOffer ? ` (“${clip(unclearOffer.text, 60)}”)` : ''} could not be matched to this product. Whether this product offers a subscription could not be determined.`,
        );
      }
      if (otherOffer || plans.some(owned('other'))) {
        return result.notDetectable(
          `The page’s own purchase area was not found in the capture, and the only subscription ${otherOffer ? `offer (“${clip(otherOffer.text, 80)}”)` : 'option on the page'} belongs to another product. Whether this product offers a subscription could not be determined.`,
        );
      }
    } else if (listed.kind === 'none' && unclearOffer) {
      return result.notDetectable(
        `A subscription option (${quoted(unclearOffer.text)}) is shown next to a link to another product. Shopify lists no plan for this product, but some subscription apps do not use Shopify’s plans, so whether the option is this product’s could not be determined.`,
      );
    } else if (unclearOffer || unclearPlan) {
      return result.notDetectable(
        `A subscription option${unclearOffer ? ` (“${clip(unclearOffer.text, 60)}”)` : ''} is shown next to a link to another product, and nothing in the capture connects it to this product’s purchase form. Whether it belongs to this product could not be determined.`,
      );
    }
    const unlistedPlan = plans.find((p) => owned('other')(p) && byListing(p));
    const otherNote = otherOffer
      ? [
          page.evidenceFor(
            otherOffer,
            byListing(otherOffer)
              ? `The subscription offer “${clip(otherOffer.text, 100)}” is for a plan that Shopify does not list for this product, so it was not counted.`
              : `The subscription offer “${clip(otherOffer.text, 100)}” belongs to another product shown on the page, so it was not counted.`,
          ),
        ]
      : unlistedPlan
        ? [
            page.evidenceFor(
              unlistedPlan,
              'The purchase options next to the link to another product are for a plan that Shopify does not list for this product, so they were not counted.',
            ),
          ]
        : [];

    if (listed.kind === 'subscription') {
      return result.warning(
        [
          page.evidenceMissing(
            `Shopify’s product data lists a subscription plan for this product${named(listed.name)}, but no subscription option for it was visible on this page.`,
          ),
          ...otherNote,
        ],
        {
          summary: 'This product has a subscription plan; no option for it is shown on the page.',
          confidence: 0.6,
        },
      );
    }

    // Only this product's wording counts: a recommended refill or supplement says nothing about it.
    const replenishable = REPLENISHABLE_RE.exec(ownProductText(page));
    if (apps.length > 0) {
      return result.warning(
        [
          page.evidenceMissing(
            `A subscription app (${apps.map((a) => a.name).join(', ')}) is installed, but no subscription option was visible on this product page.`,
          ),
          ...otherNote,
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
        ...otherNote,
      ],
      {
        summary: 'Replenishable product without a subscription option (hypothesis).',
        confidence: 0.55,
      },
    );
  },
});
