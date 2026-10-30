import { defineCheck, result } from '../../define-check.js';
import { UPSELL_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'cart.upsell',
  category: 'aov_levers',
  pageType: 'cart',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov'],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 1,
  title: 'Cart offers an in-cart upsell or cross-sell',
  whyItMatters:
    'The cart is where shoppers have already decided to buy; a relevant add-on (“Add socks for $9”) there is accepted far more often than anywhere else.',
  fixGuide: {
    what: 'Add a small recommendations module in the cart drawer and cart page: 1–3 low-priced, complementary items with a one-tap “Add” button.',
    why: 'Intent is highest in the cart. Low-ticket complementary items added here raise average order value without hurting conversion — as long as the module stays compact and never hides the checkout button.',
    steps: [
      'Pick 3–6 “add-on” products under ~30% of your average order value (accessories, refills, care products).',
      'Open Online Store → Themes → Customize → Theme settings → Cart (or the Cart drawer section in {{themeName}}). If there is a “Cart recommendations” / “Upsell products” setting, enable it and choose a collection of add-ons.',
      'For the cart page: Customize → Cart → Add section → “Product recommendations” or “Featured collection” below the cart items.',
      'If the theme has no option, install a cart upsell app and enable its cart drawer app block (Theme settings → App embeds), limiting it to 1–3 items.',
      'Use a short title: “Complete your order” or “Add before checkout”.',
      'Test on mobile: the Checkout button must stay visible without scrolling past the upsell.',
    ],
    freeOption:
      'Theme cart recommendations setting or a Featured collection section on the cart page.',
    appOption:
      'A cart upsell / cart drawer app (category: upsell and cross-sell) with rules (e.g. “if cart contains X, offer Y”).',
    measure: 'Attributed upsell revenue from the app, items per order and AOV (Shopify Analytics).',
  },
  evaluate(ctx) {
    const pages = [
      ctx.page('cart_drawer', 'mobile'),
      ctx.page('cart', 'mobile'),
      ctx.page('cart_drawer', 'desktop'),
      ctx.page('cart', 'desktop'),
    ].filter((p) => p !== undefined);
    if (pages.length === 0) return result.notDetectable('The cart could not be captured.');

    for (const page of pages) {
      const section = page
        .select(
          '.cart-upsell, .cart-recommendations, .cart__recommendations, .cart-drawer__upsell, .upsell, .cross-sell, .rebuy-cart__flyout-recommendations, .rebuy-widget, product-recommendations, .product-recommendations, .cart-addons, .cart__addons, [data-cart-upsell], [data-upsell]',
        )
        .find(
          (e) =>
            (e.visible || e.box.h > 0) &&
            page.descendantsOf(e).some((d) => d.tag === 'a' && /\/products\//.test(d.href ?? '')),
        );
      const heading = page.elements.find(
        (e) =>
          e.visible &&
          !page.inChrome(e) &&
          /^h[1-6]$/.test(e.tag) &&
          UPSELL_RE.test(e.text) &&
          e.text.length <= 60,
      );
      const hit = section ?? heading;
      if (hit) {
        const products = new Set(
          page
            .descendantsOf(hit)
            .filter((d) => d.tag === 'a' && /\/products\//.test(d.href ?? ''))
            .map((d) => d.href?.split('?')[0]),
        );
        return result.pass(
          [
            page.evidenceFor(
              hit,
              `In-cart recommendations found in the ${page.pageType === 'cart_drawer' ? 'cart drawer' : 'cart'} (“${hit.text.slice(0, 60)}”)${products.size ? ` with ${products.size} products` : ''}.`,
            ),
          ],
          {
            summary: `Cart upsell present with ${products.size || 'several'} products.`,
          },
        );
      }
    }

    const first = pages[0];
    if (!first) return result.notDetectable('The cart could not be captured.');
    const apps = ctx.appsIn('upsell_cross_sell');
    if (apps.length > 0) {
      return result.warning(
        [
          first.evidenceMissing(
            `An upsell app (${apps.map((a) => a.name).join(', ')}) is installed but no recommendations were visible in the cart.`,
          ),
        ],
        {
          summary: 'Upsell app installed; no cart recommendations rendered.',
          confidence: 0.7,
        },
      );
    }
    return result.fail(
      [
        first.evidenceMissing(
          'No upsell or cross-sell products were found in the cart or cart drawer.',
        ),
      ],
      { summary: 'No in-cart upsell.' },
    );
  },
});
