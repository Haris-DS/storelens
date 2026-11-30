import { neutralSteps, neutralizeText } from './neutral';
import type { EditorTarget, FixGuideOverride, PlatformAdapter, StoreRef } from './types';

/** wp-admin paths for each editor target. */
const WP_ADMIN_PATHS: Record<EditorTarget, string> = {
  theme: 'customize.php',
  products: 'edit.php?post_type=product',
  shipping: 'admin.php?page=wc-settings&tab=shipping',
  apps: 'plugin-install.php',
  checkout: 'admin.php?page=wc-settings&tab=checkout',
  analytics: 'admin.php?page=wc-admin&path=/analytics/overview',
};

const EDITOR =
  'WordPress admin (Appearance → Customize / Editor, or your page builder such as Elementor)';

/**
 * WooCommerce-specific steps for the checks where Shopify's wording would mislead most. Menu
 * paths are WooCommerce core / WordPress core; where a plugin is needed the step names the
 * plugin *category* (merchants' stacks differ), plus the free core option when one exists.
 * Checks without an entry fall back to platform-neutral steps (`platformSpecific: false`).
 */
export const WOO_OVERRIDES: Record<string, FixGuideOverride> = {
  'pdp.sticky_atc': {
    steps: [
      'Check your theme first: Appearance → Customize → WooCommerce → Single Product (Astra, Kadence, Blocksy, Flatsome and Woodmart all ship a “sticky add to cart” option).',
      'With Elementor Pro, edit the Single Product template and add a sticky section (Advanced → Motion Effects → Sticky: Bottom) containing the Add to Cart widget, visible on mobile only.',
      'Otherwise install a sticky add-to-cart plugin from Plugins → Add New and enable it for mobile product pages.',
      'Make sure the bar keeps the selected variation (variable products) and does not cover the cookie banner or chat bubble.',
      'Test on a phone: scroll to the reviews, tap the sticky button and confirm the right variation lands in the cart.',
    ],
    freeOption: 'Built-in sticky add-to-cart setting in most popular WooCommerce themes.',
    appOption:
      'A sticky add-to-cart plugin from the WordPress plugin directory (free tiers are common).',
  },
  'pdp.trust_badges': {
    steps: [
      'Edit the Single Product template (Appearance → Editor → Templates → Single Product, or Elementor → Theme Builder → Single Product).',
      'Directly under the Add to Cart button add a short row: secure checkout, accepted payment icons, free returns window, shipping promise.',
      'Use real facts only — the return window and shipping times from WooCommerce → Settings → Shipping and your refund policy page.',
      'Keep it to 3–4 items with small icons so it does not push the button down on mobile.',
    ],
    freeOption:
      'A Group/Columns block (or Elementor Icon List widget) placed under the Add to Cart button.',
    appOption: 'A trust-badge plugin, if you want payment icons generated automatically.',
  },
  'pdp.express_payments': {
    steps: [
      'Install WooPayments or the WooCommerce Stripe Payment Gateway (or your PSP’s official plugin) if you have not already.',
      'Go to WooCommerce → Settings → Payments, open the gateway and enable Express checkouts / Payment Request Buttons (Apple Pay, Google Pay).',
      'Enable the buttons on Product pages (and Cart), then verify your domain for Apple Pay when the gateway asks.',
      'Add PayPal Payments for PayPal / Pay Later buttons if your customers use PayPal.',
      'Test on an iPhone (Safari) and an Android phone that the buttons appear under Add to Cart.',
    ],
    freeOption: 'WooPayments or the Stripe gateway plugin — express buttons are included free.',
    appOption: 'PayPal Payments for PayPal/Pay Later buttons.',
  },
  'cart.express_checkout': {
    steps: [
      'In WooCommerce → Settings → Payments, open your Stripe/WooPayments gateway and enable Express checkouts on the Cart (and mini-cart if supported).',
      'If you use the block-based Cart page, confirm the express buttons render at the top of the Cart block (Pages → Cart → edit).',
      'Test adding a product and paying with Apple Pay / Google Pay in test mode.',
    ],
    freeOption: 'Express checkout in WooPayments or the Stripe gateway plugin.',
  },
  'cart.free_shipping_bar': {
    steps: [
      'Set the threshold first: WooCommerce → Settings → Shipping → your zone → Add shipping method → Free shipping → requires “A minimum order amount” of {{freeShippingThreshold}}.',
      'Add a progress message to the cart and mini-cart: many themes have a “free shipping bar” option under Customize → WooCommerce → Cart; otherwise use a free-shipping-bar plugin.',
      'Show the remaining amount (“You’re {{currency}}12 away from free shipping”) and a filled bar once reached.',
      'Mention the threshold in the announcement bar too.',
    ],
    freeOption: 'WooCommerce core Free shipping method + your theme’s cart notice setting.',
    appOption: 'A free-shipping progress bar plugin.',
  },
  'cart.upsell': {
    steps: [
      'Edit each key product (Products → edit → Product data → Linked Products) and add Cross-sells — WooCommerce shows them on the cart page.',
      'On a block-based cart, make sure the Cart block’s “Cross-Sells” inner block is visible (Pages → Cart → edit).',
      'Pick inexpensive complements (under ~25% of the cart value) so the add-on feels easy.',
      'For a side-cart/drawer, use a side-cart plugin that shows cross-sells inside the drawer.',
    ],
    freeOption: 'WooCommerce core Cross-sells (Linked Products).',
    appOption: 'A side-cart or cart-upsell plugin.',
  },
  'pdp.cross_sell': {
    steps: [
      'Products → edit → Product data → Linked Products → add Upsells (shown on the product page as “You may also like…”).',
      'Check the Single Product template still contains the Upsells / Related Products block (Appearance → Editor, or the Elementor Upsells widget).',
      'Choose genuinely complementary items, not just the same category.',
    ],
    freeOption: 'WooCommerce core Upsells and Related Products.',
  },
  'pdp.reviews_near_title': {
    steps: [
      'Enable reviews: WooCommerce → Settings → Products → Enable product reviews and star rating.',
      'Edit the Single Product template and move the Product Rating block (or Elementor Product Rating widget) directly under the product title.',
      'Make the stars link to the reviews tab/section.',
    ],
    freeOption: 'WooCommerce core reviews and the Product Rating block.',
    appOption: 'A review plugin with photo reviews and review-request emails.',
  },
  'global.reviews_app': {
    steps: [
      'Enable WooCommerce reviews (WooCommerce → Settings → Products → Reviews) and turn on “Reviews can only be left by verified owners”.',
      'Install a review plugin that sends automatic review-request emails after delivery and supports photo reviews.',
      'Show the average rating on product pages and collection/shop cards.',
    ],
    freeOption: 'WooCommerce core reviews.',
    appOption: 'A review plugin with review requests and photo reviews.',
  },
  'pdp.delivery_estimate': {
    steps: [
      'Decide an honest estimate per shipping zone (WooCommerce → Settings → Shipping).',
      'Add a line near Add to Cart such as “Order today, delivered by Tue, Dec 9” — via a delivery-date/estimate plugin or a theme “delivery info” option.',
      'Exclude weekends and holidays and set a daily cut-off time.',
    ],
    appOption: 'An estimated-delivery-date plugin.',
  },
  'pdp.shipping_returns_near_atc': {
    steps: [
      'Edit the Single Product template and add a short block under Add to Cart: shipping cost/threshold and return window.',
      'Link each line to your Shipping and Refund policy pages (Settings → Privacy shows the policy page; create a Shipping page if missing).',
      'Optionally use an accordion (Details block or Elementor Accordion) for the full text.',
    ],
    freeOption: 'Paragraph/Details blocks in the Single Product template.',
  },
  'pdp.bundle_or_volume_discount': {
    steps: [
      'Create quantity breaks with a dynamic-pricing / discount-rules plugin (e.g. 2 for 10% off, 3 for 15%).',
      'Or build bundles with WooCommerce Product Bundles / Grouped products (Products → Add New → Product data: Grouped product).',
      'Show the tiers on the product page above Add to Cart so the savings are visible before adding.',
    ],
    freeOption: 'Grouped products (core) for simple bundles.',
    appOption: 'A discount-rules / dynamic-pricing plugin for quantity breaks.',
  },
  'global.announcement_bar': {
    steps: [
      'Check Appearance → Customize → Header for a “top bar” / announcement setting (most WooCommerce themes have one).',
      'Otherwise add a full-width Group block at the top of the header template part (Appearance → Editor → Patterns → Header).',
      'Write one concrete offer: free-shipping threshold, current promo or returns promise — not a generic welcome.',
    ],
    freeOption: 'Your theme’s top-bar setting or a header Group block.',
    appOption: 'A notification/announcement bar plugin.',
  },
  'collection.filters_sort': {
    steps: [
      'Use the block-based Product Collection with the Product Filters blocks (price, attribute, stock status, rating) on the shop/category template.',
      'Create filterable attributes first: Products → Attributes (size, colour, material), then assign them to products.',
      'Keep the sort dropdown (Catalog Sorting block) visible on mobile and default to “Popularity”.',
    ],
    freeOption: 'WooCommerce core Product Filters blocks.',
    appOption: 'An AJAX product-filter plugin for large catalogues.',
  },
  'cart.type': {
    steps: [
      'Enable AJAX add to cart: WooCommerce → Settings → Products → “Enable AJAX add to cart buttons on archives”.',
      'Add the Mini-Cart block to the header (Appearance → Editor → Patterns → Header) and set it to open a drawer on add.',
      'Or use a side-cart plugin that slides out after Add to Cart, with a Checkout button at the top.',
    ],
    freeOption: 'WooCommerce core Mini-Cart block.',
    appOption: 'A side-cart / cart-drawer plugin.',
  },
  'aov.post_purchase_upsell': {
    steps: [
      'Choose a one-click post-purchase upsell plugin that supports your payment gateway (Stripe/WooPayments support saved-card upsells).',
      'Offer one complementary, lower-priced product on the thank-you page with a time-limited discount.',
      'Track take rate and refunds for two weeks before adding more offers.',
    ],
    appOption: 'A one-click post-purchase / thank-you-page upsell plugin.',
  },
  'aov.free_shipping_threshold': {
    steps: [
      'WooCommerce → Settings → Shipping → each zone → Free shipping → “A minimum order amount” → set it to about 1.2–1.3× your current average order value ({{freeShippingThreshold}}).',
      'Keep a paid shipping method for orders below the threshold.',
      'Announce the threshold in the announcement bar and the cart.',
    ],
    freeOption: 'WooCommerce core Free shipping method.',
  },
  'global.search_visible': {
    steps: [
      'Add the Product Search block to the header template part (Appearance → Editor → Patterns → Header) and keep it visible on mobile (icon that opens a field is fine).',
      'For instant results and typo tolerance, use a live/AJAX product search plugin.',
    ],
    freeOption: 'WooCommerce core Product Search block.',
    appOption: 'A live product-search plugin with autocomplete.',
  },
  'pdp.image_count': {
    steps: [
      'Products → edit → Product gallery → add at least 4 images: front, back/side, detail close-up, in use/on model.',
      'Enable zoom and lightbox (on by default in most themes; check Customize → WooCommerce → Single Product).',
      'Add a short product video via a product-video plugin or your theme’s gallery video option.',
    ],
    freeOption: 'WooCommerce core product gallery with zoom/lightbox.',
    appOption: 'A product-video gallery plugin.',
  },
  'global.policies_linked': {
    steps: [
      'Create Shipping, Returns/Refund, Privacy and Contact pages (Pages → Add New); set the privacy page under Settings → Privacy.',
      'Add them to the footer menu (Appearance → Menus, or the footer template part in Appearance → Editor).',
      'Link the refund page in WooCommerce → Settings → Advanced → Page setup → Terms and conditions if you use it at checkout.',
    ],
    freeOption: 'WordPress pages + footer navigation.',
  },
};

export const wooCommerceAdapter: PlatformAdapter = {
  id: 'woocommerce',
  label: 'WooCommerce',
  editorName: EDITOR,
  connections: { orders: true, products: true, customers: true },
  adaptFixGuide(checkId, guide) {
    const override = WOO_OVERRIDES[checkId];
    const base = {
      ...guide,
      what: neutralizeText(guide.what),
      why: neutralizeText(guide.why),
      freeOption: neutralizeText(guide.freeOption),
      appOption: neutralizeText(guide.appOption),
      measure: neutralizeText(guide.measure),
      platform: 'woocommerce' as const,
    };
    if (!override) return { ...base, steps: neutralSteps(guide, EDITOR), platformSpecific: false };
    return {
      ...base,
      steps: override.steps,
      freeOption: override.freeOption ?? base.freeOption,
      appOption: override.appOption ?? base.appOption,
      measure: override.measure ?? base.measure,
      platformSpecific: true,
    };
  },
  editorLink(target, store: StoreRef) {
    try {
      const origin = new URL(store.url).origin;
      return `${origin}/wp-admin/${WP_ADMIN_PATHS[target]}`;
    } catch {
      return null;
    }
  },
};
