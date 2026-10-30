import { defineCheck, result } from '../../define-check.js';
import { EXPRESS_PAYMENT_SELECTOR, primaryAddToCart } from '../../lib/shopify.js';

const EXPRESS_TEXT_RE =
  /\b(buy (it )?now|buy with (shop ?pay|apple pay|google pay|paypal)|shop ?pay|apple pay|google pay|paypal|more payment options)\b/i;

export default defineCheck({
  id: 'pdp.express_payments',
  category: 'cart_checkout',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['shopify'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'Dynamic checkout / express payment buttons on the product page',
  whyItMatters:
    'Shop Pay, Apple Pay and PayPal buttons let a ready buyer skip the cart and the address form; accelerated checkouts convert markedly better on mobile.',
  fixGuide: {
    what: 'Enable dynamic checkout buttons (Shop Pay, Apple Pay, Google Pay, PayPal) under the Add to cart button on product pages.',
    why: 'Express wallets pre-fill address and payment, turning a 4-step checkout into one tap. Shopify reports significantly higher conversion for Shop Pay checkouts versus regular checkout.',
    steps: [
      'In Shopify admin go to Settings → Payments. Under Shopify Payments → Manage, enable the wallets you can offer (Shop Pay, Apple Pay, Google Pay). Activate PayPal Express under Additional payment methods if you use PayPal.',
      'Open Online Store → Themes → Customize → Products → Default product → Product information section → Buy buttons block.',
      'Tick “Show dynamic checkout buttons” (wording varies slightly in {{themeName}}).',
      'Preview on mobile: a “Buy it now” or wallet button should appear directly below Add to cart.',
      'Enable the same option in the Featured product section if you use it on the homepage.',
      'Test one real order with Shop Pay or PayPal in test mode to confirm the flow.',
    ],
    freeOption:
      'Built into Shopify — Settings → Payments and the Buy buttons block; no cost beyond normal processing fees.',
    appOption: 'Not needed.',
    measure:
      'Share of orders paid via accelerated checkouts (Analytics → Reports → Payments) and mobile checkout conversion rate.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');
    const atc = primaryAddToCart(page);

    const express = page.select(EXPRESS_PAYMENT_SELECTOR).find((e) => e.box.h > 0 || e.visible);
    const byText = page.elements.find(
      (e) =>
        e.visible &&
        e.interactive &&
        EXPRESS_TEXT_RE.test(e.text) &&
        e.text.length <= 40 &&
        !e.fixedAncestor,
    );

    const hit = express ?? byText;
    if (hit) {
      const visibleNow = hit.visible;
      return result.pass(
        [
          page.evidenceFor(
            hit,
            `Express checkout button present (“${hit.text || 'dynamic checkout'}”)${visibleNow ? '' : ' (rendered after load)'}.`,
          ),
        ],
        {
          summary: 'Dynamic checkout buttons are enabled.',
          confidence: visibleNow ? 1 : 0.8,
        },
      );
    }

    const evidence = atc
      ? [
          page.evidenceFor(
            atc,
            'Only the standard Add to cart button is shown; no Shop Pay / Buy it now / wallet button was found.',
          ),
        ]
      : [
          page.evidenceMissing(
            'No dynamic checkout or express payment buttons were found on the product page.',
          ),
        ];
    return result.fail(evidence, { summary: 'No express payment buttons on the product page.' });
  },
});
