import { defineCheck, result } from '../../define-check.js';
import { EXPRESS_PAYMENT_SELECTOR } from '../../lib/shopify.js';
import { CHECKOUT_RE } from '../../lib/text.js';

const EXPRESS_TEXT_RE =
  /\b(shop ?pay|apple pay|google pay|paypal|buy with|express checkout|more payment options)\b/i;

export default defineCheck({
  id: 'cart.express_checkout',
  category: 'cart_checkout',
  pageType: 'cart',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['shopify'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Express checkout buttons in the cart',
  whyItMatters:
    'Shop Pay, PayPal and wallet buttons in the cart let returning shoppers pay in one tap; without them every mobile checkout starts with a form.',
  fixGuide: {
    what: 'Show accelerated checkout buttons (Shop Pay, Apple Pay, Google Pay, PayPal) next to the regular Checkout button in the cart and cart drawer.',
    why: 'Wallets pre-fill shipping and payment details. Especially on mobile, this removes the typing that causes checkout abandonment.',
    steps: [
      'Settings → Payments: under Shopify Payments → Manage, enable Shop Pay, Apple Pay and Google Pay; under Additional payment methods, activate PayPal Express if you use PayPal.',
      'Open Online Store → Themes → Customize → Cart (page) and the Cart drawer section (or Theme settings → Cart in {{themeName}}).',
      'Enable “Show dynamic checkout buttons” / “Enable additional checkout buttons”.',
      'Keep the regular Checkout button as the primary button and the wallet buttons directly below it.',
      'Test in a phone browser where a wallet is set up (Safari for Apple Pay) to confirm the buttons render.',
    ],
    freeOption: 'Built into Shopify — payment settings plus the theme’s cart setting.',
    appOption: 'Not needed.',
    measure:
      'Share of orders via accelerated checkouts and mobile checkout conversion rate (Shopify Analytics).',
  },
  evaluate(ctx) {
    const pages = [
      ctx.page('cart', 'mobile'),
      ctx.page('cart_drawer', 'mobile'),
      ctx.page('cart', 'desktop'),
      ctx.page('cart_drawer', 'desktop'),
    ].filter((p) => p !== undefined);
    if (pages.length === 0) return result.notDetectable('The cart could not be captured.');

    for (const page of pages) {
      const express = page.select(EXPRESS_PAYMENT_SELECTOR).find((e) => e.visible || e.box.h > 0);
      const byText = page.elements.find(
        (e) => e.visible && e.interactive && EXPRESS_TEXT_RE.test(e.text) && e.text.length <= 40,
      );
      const hit = express ?? byText;
      if (hit) {
        return result.pass(
          [
            page.evidenceFor(
              hit,
              `Express checkout button present in the ${page.pageType === 'cart_drawer' ? 'cart drawer' : 'cart'} (“${hit.text || 'dynamic checkout'}”).`,
            ),
          ],
          {
            summary: 'Express checkout buttons shown in the cart.',
            confidence: hit.visible ? 1 : 0.8,
          },
        );
      }
    }

    const first = pages[0];
    if (!first) return result.notDetectable('The cart could not be captured.');
    const checkout = first.elements.find(
      (e) => e.visible && e.interactive && (CHECKOUT_RE.test(e.text) || e.name === 'checkout'),
    );
    const ev = checkout
      ? [
          first.evidenceFor(
            checkout,
            'Only the standard Checkout button is shown; no Shop Pay / PayPal / wallet buttons in the cart.',
          ),
        ]
      : [first.evidenceMissing('No express checkout buttons were found in the cart.')];
    return result.fail(ev, { summary: 'No express checkout in the cart.' });
  },
});
