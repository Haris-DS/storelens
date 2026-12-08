import { defineCheck, result } from '../../define-check';

export default defineCheck({
  id: 'cart.type',
  category: 'cart_checkout',
  pageType: 'cart_drawer',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Adding to cart opens a cart drawer instead of leaving the page',
  whyItMatters:
    'A drawer confirms the add instantly and keeps shoppers on the product page to continue browsing; redirecting to the cart page breaks the flow and lowers items per order.',
  fixGuide: {
    what: 'Set the cart behaviour so that Add to cart opens a slide-out drawer (with a clear “Checkout” and “Continue shopping” path) rather than navigating to the cart page.',
    why: 'Drawers reduce friction: the shopper sees confirmation, subtotal and checkout button without a page load, and can keep shopping — which raises items per order. Full-page redirects interrupt browsing.',
    steps: [
      'Open Online Store → Themes → Customize → Theme settings → Cart (in {{themeName}}).',
      'Set “Cart type” to “Drawer”. (Options are usually Drawer / Page / Notification.)',
      'Enable “Show vendor”/“Show cart note” only if needed; keep the drawer simple.',
      'Add a cart drawer upsell block if the theme offers one (see the “In-cart upsell” finding).',
      'Test on a phone: tap Add to cart, confirm the drawer opens, shows the item, subtotal and a Checkout button, and can be closed to continue shopping.',
    ],
    freeOption: 'Theme settings → Cart → Cart type: Drawer (built into most current themes).',
    appOption:
      'A cart drawer app (category: cart drawer / upsell) if your theme has no drawer; most also add upsells and a free-shipping bar.',
    measure:
      'Items per order and cart → checkout rate (Shopify Analytics → Online store conversion funnel).',
  },
  evaluate(ctx) {
    const drawer = ctx.page('cart_drawer', 'mobile') ?? ctx.page('cart_drawer', 'desktop');
    const cart = ctx.page('cart', 'mobile') ?? ctx.page('cart', 'desktop');
    const pdp = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');

    if (!drawer && !cart)
      return result.notDetectable('Neither the cart page nor a cart drawer could be captured.');

    if (drawer?.capture.drawerOpened) {
      const panel =
        drawer
          .selectVisible(
            'cart-drawer, .cart-drawer, #CartDrawer, .drawer--cart, .mini-cart, .minicart, [data-cart-drawer], .cart-popup, .ajaxcart, .side-cart, [role="dialog"]',
          )
          .find((e) => e.box.h > 100) ??
        drawer.elements.find(
          (e) =>
            e.visible &&
            e.position === 'fixed' &&
            e.box.h > 200 &&
            e.box.w >= drawer.viewport.width * 0.5,
        );
      const ev = panel
        ? [drawer.evidenceFor(panel, 'A cart drawer opened after adding a product to the cart.')]
        : [drawer.evidenceMissing('A cart drawer opened after adding a product to the cart.')];
      return result.pass(ev, { summary: 'Cart drawer opens on add to cart.' });
    }

    // Drawer markup exists in the page but did not open (or capture could not click).
    const pageWithMarkup = pdp ?? cart;
    const drawerMarkup = pageWithMarkup?.select(
      'cart-drawer, .cart-drawer, #CartDrawer, .drawer--cart, .mini-cart, #mini-cart, .minicart, [data-cart-drawer], .side-cart, .ajaxcart',
    )[0];
    if (drawerMarkup && pageWithMarkup) {
      return result.pass(
        [pageWithMarkup.evidenceFor(drawerMarkup, 'Cart drawer markup is present in the theme.')],
        {
          summary: 'Cart drawer present (not opened during capture).',
          confidence: 0.7,
        },
      );
    }

    if (drawer && drawer.capture.drawerOpened === false) {
      // "No drawer" only means something if the click really put the product in the cart.
      if (drawer.capture.cart?.itemCount === 0)
        return result.notDetectable(
          'We clicked Add to cart but the product was not added (the cart stayed empty), so whether a cart drawer opens could not be verified.',
        );
      return result.fail(
        [
          drawer.evidenceMissing(
            drawer.capture.url.includes('/cart')
              ? 'Adding to cart sent the shopper to the cart page instead of opening a drawer.'
              : 'Adding to cart did not open a drawer; the store uses a full cart page redirect or a small notification.',
          ),
        ],
        {
          summary: 'No cart drawer on add to cart.',
        },
      );
    }
    // We never managed to click Add to cart (no standard button, sold out, or out of time), so
    // what happens on add is unknown. Having a /cart page proves nothing: drawer themes have one.
    return result.notDetectable(
      'We could not click Add to cart on the product page, so whether a cart drawer opens could not be verified.',
    );
  },
});
