import { defineCheck, result } from '../../define-check.js';
import { CHECKOUT_RE } from '../../lib/text.js';

const DISCOUNT_FIELD_RE = /\b(discount|promo|coupon|voucher|gift card) ?(code)?\b/i;

export default defineCheck({
  id: 'cart.discount_field_placement',
  category: 'cart_checkout',
  pageType: 'cart',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 1,
  title: 'Discount code field does not pull shoppers away from checkout',
  whyItMatters:
    'A big empty “Discount code” box in the cart sends shoppers off to hunt for coupons — and a share of them never comes back.',
  fixGuide: {
    what: 'Keep the discount code entry collapsed (a small “Have a discount code?” link) or leave it to the checkout page, instead of an open input field above the Checkout button in the cart.',
    why: 'An open coupon field signals “others are paying less” and triggers coupon hunting on Google, which leaks sessions to affiliate sites or ends the purchase. Shopify’s checkout already has a discount field.',
    steps: [
      'Open Online Store → Themes → Customize → Cart and the Cart drawer section (or Theme settings → Cart in {{themeName}}).',
      'If there is a “Show discount code field” setting, turn it off — Shopify checkout shows a discount field anyway.',
      'If you must keep it in the cart, choose a collapsed style (“Have a discount code?” link that expands) and place it below the Checkout button.',
      'Prefer automatic discounts (Discounts → Create discount → Automatic) for promotions so most shoppers never need a code.',
      'If a discount field was added by an app, disable it in the app or its app embed (Theme settings → App embeds).',
    ],
    freeOption: 'Theme cart settings and automatic discounts.',
    appOption: 'Not needed.',
    measure:
      'Cart → checkout rate and exit rate from the cart page (Shopify Analytics → Online store conversion funnel; a heatmap tool for exits).',
  },
  evaluate(ctx) {
    const pages = [
      ctx.page('cart', 'mobile'),
      ctx.page('cart_drawer', 'mobile'),
      ctx.page('cart', 'desktop'),
      ctx.page('cart_drawer', 'desktop'),
    ].filter((p) => p !== undefined);
    if (pages.length === 0) return result.notDetectable('The cart could not be captured.');

    const page = pages[0];
    if (!page) return result.notDetectable('The cart could not be captured.');

    const field = page.elements.find(
      (e) =>
        e.tag === 'input' &&
        (e.type === 'text' || e.type === undefined || e.type === 'search') &&
        ((e.name !== undefined && /discount|promo|coupon|voucher|reduction/i.test(e.name)) ||
          (e.placeholder !== undefined && DISCOUNT_FIELD_RE.test(e.placeholder)) ||
          (e.ariaLabel !== undefined && DISCOUNT_FIELD_RE.test(e.ariaLabel)) ||
          (e.id !== undefined && /discount|promo|coupon|voucher/i.test(e.id))),
    );
    const toggle = page.elements.find(
      (e) =>
        e.visible &&
        (e.tag === 'summary' || e.interactive) &&
        DISCOUNT_FIELD_RE.test(e.text) &&
        e.text.length <= 60 &&
        !(field && e.idx === field.idx),
    );
    const checkout = page.elements.find(
      (e) => e.visible && e.interactive && (CHECKOUT_RE.test(e.text) || e.name === 'checkout'),
    );

    if (!field && !toggle) {
      const ev = checkout
        ? [
            page.evidenceFor(
              checkout,
              'The cart has no discount code field; shoppers enter codes at checkout.',
            ),
          ]
        : [page.evidenceMissing('The cart has no discount code field.')];
      return result.pass(ev, { summary: 'No discount field in the cart (entered at checkout).' });
    }

    if (field && field.visible) {
      const aboveCheckout = checkout ? field.box.y < checkout.box.y : true;
      const ev = [
        page.evidenceFor(
          field,
          `An open discount code field is shown in the cart${aboveCheckout ? ' above the Checkout button' : ''}.`,
        ),
      ];
      if (aboveCheckout)
        return result.fail(ev, { summary: 'Open discount field above the Checkout button.' });
      return result.warning(ev, { summary: 'Open discount field in the cart (below checkout).' });
    }

    if (toggle) {
      return result.pass(
        [page.evidenceFor(toggle, `Discount code entry is collapsed behind “${toggle.text}”.`)],
        { summary: 'Discount field is collapsed.' },
      );
    }
    return result.pass(
      [page.evidenceMissing('The discount field is present but hidden by default.')],
      { summary: 'Discount field hidden by default.', confidence: 0.7 },
    );
  },
});
