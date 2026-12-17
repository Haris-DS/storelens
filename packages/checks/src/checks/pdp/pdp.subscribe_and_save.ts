import type { CheckAdvice, CheckResult } from '@storelens/shared';
import type { CheckContext, PageView } from '../../context';
import { defineCheck, result } from '../../define-check';
import { cartOutcome, presetPlan, purchaseTerms } from '../../lib/preset-plan';
import {
  hasOwnPurchaseArea,
  isEmptySellingPlanField,
  listedPlans,
  ownProductText,
  settledByListedPlans,
  subscriptionOwner,
  type OfferOwner,
} from '../../lib/shopify';
import { clip, normalizeText } from '../../lib/text';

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

/**
 * The standard guide is about offering a subscription. A page that already starts one without
 * saying so needs the opposite advice: say what the shopper is about to agree to.
 */
export const RENEWAL_TERMS_ADVICE: CheckAdvice = {
  title: 'Subscription price and renewal are shown before Add to cart',
  whyItMatters:
    'The purchase button starts an order that repeats. Shoppers who first learn that in the cart, or from a second charge, can feel misled, cancel or ask for their money back.',
  fixGuide: {
    // Merchants read this paragraph without the steps below, which only StoreLens staff see.
    what: 'Next to the purchase button, say that the selected option is a subscription and show the amount due today, the renewal charge and how often it renews, for example “[amount] today, then [amount] every [number] days until you cancel”. Change all three when the shopper picks another pack. Offer a one-time purchase that removes the plan, or say that the product is sold by subscription only.',
    why: 'Shoppers decide on the price and terms they see beside the button. When the repeat charge is stated there, the people who subscribe meant to, which protects trust and reduces cancellations and refund requests.',
    steps: [
      'Open the settings of the app that manages your subscriptions (Shopify admin → Apps) and turn on its purchase options for this product. The plan the button submits now is {{planName|the one preselected in that app}}.',
      'In Online Store → Themes → Customize → Products, place those options between the price and the purchase button, so they are visible without opening anything.',
      'Show the amount due today for the selected pack, after any first-order discount: “Due today: [amount]”. In theme code this is checkout_charge_amount on the selling plan allocation.',
      'Show the renewal charge on the next line, even when it equals today’s amount: “Then [amount] for each renewal”. If the discount changes after the first order, show the later price (price_adjustments on the selling plan allocation).',
      'State the interval in the same sentence as the renewal charge, with how to stop it: “every [number] days until you cancel in your account”. Make all three update when the shopper changes the pack or the plan.',
      'Add a one-time purchase option that clears the plan: Shopify treats an empty selling_plan field as a one-time order. If there is no one-time option, remove any text that suggests one.',
      'Check it in a private window: select each pack and option, press the button, and confirm that the cart shows the same plan, amount and interval as the product page.',
    ],
    freeOption:
      'Use the purchase options block of the subscription app you already have. Shopify’s own Subscriptions app is free and includes one. As a first step, one line of text beside the button is enough if it states all three correctly.',
    appOption:
      'No extra app is needed, because the plan already comes from one. If its block cannot show the renewal charge and interval, ask the app’s support team or a theme developer to add them.',
    measure:
      'Cancellations and refund requests around the first renewal. Also watch the split between one-time and subscription orders (your subscription app’s reports and Shopify Analytics).',
    rollout: 'everyone',
  },
};

/**
 * Judges a purchase button whose form holds a subscription plan before the shopper has chosen
 * anything, from what the button submits, what the page says next to it and what the cart held
 * afterwards. Undefined when the form holds no such plan, or when the page's own options are what
 * needs judging.
 */
function judgePresetPlan(ctx: CheckContext, page: PageView): CheckResult | undefined {
  const preset = presetPlan(page);
  if (!preset) return undefined;
  const outcome = cartOutcome(ctx, page, preset);
  const confirmed =
    outcome.kind === 'plan' && outcome.plan.id !== null && outcome.plan.id === preset.id
      ? outcome
      : undefined;
  const recurring = preset.recurring ?? confirmed?.plan.recurring ?? null;
  // A single later delivery, such as a pre-order, is not a subscription.
  if (recurring === false) return undefined;

  const name = preset.name ?? (confirmed?.plan.name || undefined);
  const terms = purchaseTerms(page, name === preset.name ? preset : { ...preset, name });
  const { button } = preset;
  const label = `“${clip(button.text || button.ariaLabel || 'Add to cart', 40)}”`;
  const planText = name ? `the plan “${clip(name, 60)}”` : 'a subscription plan';
  const { oneTime } = terms;
  const choice = oneTime && `“${clip(oneTime.text, 60)}”`;

  const trial = page.capture.oneTimeTrial;
  const tried = trial !== undefined && trial.plansBefore.some((p) => p !== '');
  const works = tried && trial.plansAfter.every((p) => p === '');
  /** The trial was made on the words quoted here, not on others further away. */
  const triedHere =
    tried && oneTime !== undefined && normalizeText(trial.label) === normalizeText(oneTime.text);
  // An option that was already selected before our test visit tapped it. The capture says so, or
  // else the visit saw it on the live page.
  const preselected = oneTime?.selected ?? (tried && trial.selected === true);
  /** Our test visit tapped those words and nothing happened: they are not an option. */
  const inert = triedHere && !works && !trial.reacted;
  const listedNote = 'which Shopify’s product data lists with recurring deliveries';

  const cartEvidence = () => {
    if (!confirmed) return [];
    const { line, page: cart } = confirmed;
    const item = `${line.quantity} × “${clip(line.title, 60)}”`;
    const planName = confirmed.plan.name || name;
    const note = `After our test visit pressed the button with the page’s default selection, the cart held ${item}${planName ? ` on the plan “${clip(planName, 60)}”` : ' on a subscription plan'}.`;
    return planName && cart.bodyText.toLowerCase().includes(planName.toLowerCase())
      ? [cart.evidenceText(planName, note)]
      : [{ ...cart.evidenceText('', note), kind: 'note' as const, text: undefined }];
  };
  const elsewhereEvidence = () => {
    if (!terms.elsewhere) return [];
    const { text, el } = terms.elsewhere;
    const note = `“${clip(text, 100)}”`;
    if (!el)
      return [page.evidenceText(text, `The page mentions it away from the button: ${note}.`)];
    if (page.inChrome(el))
      return [
        page.evidenceFor(el, `The page mentions it only in the site’s header or footer: ${note}.`),
      ];
    const gap = Math.round(el.box.y - (button.box.y + button.box.h));
    return [
      page.evidenceFor(
        el,
        `The first mention on the page is ${note}, ${Math.abs(gap)}px ${gap >= 0 ? 'below' : 'above'} the button.`,
      ),
    ];
  };
  const hidden = (first: CheckResult['evidence'], summary: string, confidence = 0.9) =>
    result.fail([...first, ...elsewhereEvidence(), ...cartEvidence()], {
      summary,
      confidence,
      advice: RENEWAL_TERMS_ADVICE,
      ...(name ? { vars: { planName: `“${clip(name, 60)}”` } } : {}),
    });

  if (outcome.kind === 'no_plan') {
    return terms.near || preset.hasPlanControl
      ? undefined
      : result.notDetectable(
          `The product form holds ${name ? `the plan ${quoted(name)}` : 'a selling plan'}, but pressing the button put the product in the cart without one. Whether shoppers are offered a subscription could not be determined.`,
        );
  }

  // The selection says "one time" and the cart says otherwise. An option that clears the plan when
  // it is tapped again does not help: nobody taps what is already selected.
  if (recurring && preselected) {
    const option = oneTime?.selected || !tried ? oneTime : { text: trial.label, el: undefined };
    const optionText = clip(option?.text ?? '', 60);
    const optionEl = option?.el ?? (triedHere ? oneTime?.el : undefined);
    const again = works
      ? ' Tapping it again removed the plan, but shoppers have no reason to tap an option that is already selected.'
      : '';
    if (confirmed) {
      return hidden(
        [
          page.evidenceFor(
            button,
            `${label} submits ${planText}, ${listedNote}, while the selected option says “${optionText}”.`,
          ),
          page.evidenceFor(
            optionEl ?? button,
            `The option selected when the page opens: “${optionText}”.${again}`,
          ),
        ],
        'One-time purchase is selected, but Add to cart starts a subscription.',
      );
    }
    return result.notDetectable(
      `${quoted(optionText)} is selected while the product form holds ${name ? `the plan ${quoted(name)}` : 'a subscription plan'}, and the cart did not show which of the two the button uses.`,
    );
  }
  if (terms.near) {
    // The page's own options and wording are credited below, with what they say.
    if (!recurring || preset.hasPlanControl) return undefined;
    const { text, el } = terms.near;
    const note = `The purchase area says “${clip(text, 100)}”, and ${label} submits ${planText}.${works ? ` Choosing “${clip(trial.label, 60)}” removes the plan.` : ''}`;
    return result.pass([el ? page.evidenceFor(el, note) : page.evidenceText(text, note)], {
      summary: 'The subscription is stated next to the purchase button.',
    });
  }
  if (preset.hasPlanControl) return undefined;

  if (works && !preselected) {
    const note = `${label} submits ${planText} until a shopper picks “${clip(trial.label, 60)}”. When our test visit picked it, the form no longer held a plan.`;
    return result.pass([page.evidenceFor(oneTime?.el ?? button, note)], {
      summary: 'Shoppers can switch from the subscription to a one-time purchase.',
      confidence: 0.9,
    });
  }
  if (!recurring) {
    return result.notDetectable(
      'The product form holds a selling plan that Shopify’s product data does not describe as a subscription, and nothing next to the button mentions one. Whether the button starts a subscription could not be determined.',
    );
  }
  if (terms.unplaced) {
    return result.notDetectable(
      `The product form holds ${name ? `the plan ${quoted(name)}` : 'a subscription plan'} and the page mentions a subscription, but the capture does not show whether that is next to the purchase button.`,
    );
  }
  if (!oneTime) {
    return hidden(
      [
        page.evidenceFor(
          button,
          `${label} submits ${planText}, ${listedNote}. Nothing visible around the button says so or offers a one-time purchase.`,
        ),
      ],
      'Add to cart starts a subscription that the purchase area does not mention.',
    );
  }
  const onlyText =
    oneTime.kind === 'text' ? !triedHere || inert : oneTime.kind === 'unclear' && inert;
  if (onlyText) {
    return hidden(
      [
        page.evidenceFor(
          button,
          `${label} submits ${planText}, ${listedNote}. Nothing visible around the button says that the order repeats.`,
        ),
        ...(oneTime.el
          ? [
              page.evidenceFor(
                oneTime.el,
                inert
                  ? `The page says ${choice}, but it is not an option: tapping it changed nothing, and the form still held the plan.`
                  : `The page says ${choice} as plain text. It is not an option that shoppers can select.`,
              ),
            ]
          : []),
      ],
      'The page says one-time purchase, but Add to cart starts a subscription.',
      inert ? 0.9 : 0.7,
    );
  }
  return result.notDetectable(
    triedHere
      ? `After our test visit picked ${quoted(oneTime.text)}, the form still held ${name ? `the plan ${quoted(name)}` : 'a subscription plan'}. Some apps remove it only when the button is pressed, so whether the option works could not be determined.`
      : `The page shows ${quoted(oneTime.text)} next to a button that submits ${name ? `the plan ${quoted(name)}` : 'a subscription plan'}. Whether picking it removes the plan could not be determined.`,
  );
}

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
  version: 5,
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
    const preset = judgePresetPlan(ctx, page);
    if (preset) return preset;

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
