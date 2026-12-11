import type { ElementSnapshot } from '@storelens/shared';
import type { PageView } from '../context';
import { ADD_TO_CART_RE, SOLD_OUT_RE } from './text';
import { byPosition } from './geometry';

/** Selectors for Shopify's own dynamic checkout / express payment buttons. */
export const EXPRESS_PAYMENT_SELECTOR =
  '.shopify-payment-button, shopify-payment-button, shopify-accelerated-checkout, shopify-accelerated-checkout-cart, shop-pay-wallet-button, [data-shopify="payment-button"], [data-shopify="dynamic-checkout-cart"], .shopify-cleanslate, .additional-checkout-buttons, .dynamic-checkout__content, [data-testid="dynamic-checkout"]';

/** Product form selectors (Shopify themes + common builders), one per entry. */
const PRODUCT_FORM_SELECTORS = [
  'form[action*="/cart/add"]',
  'product-form form',
  'form[data-type="add-to-cart-form"]',
  'form[id^="product-form"]',
  'form.product-form',
  'form.shopify-product-form',
] as const;

/** Product form selectors as one CSS selector list. */
export const PRODUCT_FORM_SELECTOR = PRODUCT_FORM_SELECTORS.join(', ');

/**
 * Submit controls inside a product form. A descendant combinator does not distribute over a
 * selector list (`a, b button` is `a` or `b button`), so each form selector is paired with each
 * control. Otherwise a bare `form[action*="/cart/add"]` matches the form itself, such as the
 * Shop Pay Installments form that Dawn renders above the real button.
 */
const PRODUCT_FORM_SUBMIT_SELECTOR = PRODUCT_FORM_SELECTORS.flatMap((form) =>
  ['button[type="submit"]', 'button[name="add"]', 'input[type="submit"]'].map(
    (control) => `${form} ${control}`,
  ),
).join(', ');

/** The visible add-to-cart button(s) on a page, topmost first. */
export function findAddToCartButtons(page: PageView): ElementSnapshot[] {
  const fromForms = page
    .select(
      `${PRODUCT_FORM_SUBMIT_SELECTOR}, button[name="add"], [data-add-to-cart], .product-form__submit, .add-to-cart, #AddToCart, [id^="AddToCart"], .btn--add-to-cart, button.product-form__cart-submit`,
    )
    .filter((e) => e.visible);
  const byLabel = page.elements.filter(
    (e) =>
      e.visible &&
      e.interactive &&
      (e.tag === 'button' || e.tag === 'input' || e.role === 'button' || e.tag === 'a') &&
      (ADD_TO_CART_RE.test(e.text) ||
        (e.ariaLabel !== undefined && ADD_TO_CART_RE.test(e.ariaLabel)) ||
        (e.value !== undefined && ADD_TO_CART_RE.test(e.value))),
  );
  const seen = new Set<number>();
  const out: ElementSnapshot[] = [];
  for (const el of [...fromForms, ...byLabel]) {
    if (seen.has(el.idx)) continue;
    seen.add(el.idx);
    out.push(el);
  }
  return out.sort(byPosition);
}

/** The primary (first, in-flow) add-to-cart button — ignores sticky bars. */
export function primaryAddToCart(page: PageView): ElementSnapshot | undefined {
  const buttons = findAddToCartButtons(page);
  return buttons.find((b) => !b.fixedAncestor) ?? buttons[0];
}

/** Whether the page's product appears sold out (button label or disabled state). */
export function looksSoldOut(page: PageView): boolean {
  const buttons = findAddToCartButtons(page);
  return (
    buttons.length > 0 && buttons.every((b) => b.disabled === true || SOLD_OUT_RE.test(b.text))
  );
}

/** Product title element (h1) on a product page. */
export function productTitle(page: PageView): ElementSnapshot | undefined {
  const h1 = page.selectVisible('h1').sort(byPosition)[0];
  if (h1) return h1;
  return page.byClassOrId(/product__title|product-title|product-single__title|product_title/)[0];
}

const CONTAINER_TAGS = new Set([
  'main',
  'section',
  'article',
  'header',
  'footer',
  'body',
  'form',
  'nav',
  'aside',
]);

/** A rating widget is compact; large containers whose text merely mentions reviews are excluded. */
function isCompactWidget(e: ElementSnapshot): boolean {
  return !CONTAINER_TAGS.has(e.tag) && e.text.length <= 120 && e.box.h <= 150;
}

/** Elements that look like a star rating / review summary widget. */
export function findRatingWidgets(page: PageView): ElementSnapshot[] {
  const bySelector = page
    .selectVisible(
      '.jdgm-prev-badge, .jdgm-widget, .loox-rating, .yotpo-bottomline, .yotpo-widget-instance, .stamped-badge, .stamped-product-reviews-badge, .okeReviews, .oke-sr, .ruk_rating_snippet, .trustpilot-widget, .fera-productReviewsSummary, .junip-product-summary, .spr-badge, .spr-starrating, [data-rating], [itemprop="aggregateRating"], .rating, .star-rating, .stars, .product-rating, .reviews-badge, .review-badge',
    )
    .filter(isCompactWidget);
  const byLabel = page.elements.filter(
    (e) =>
      e.visible &&
      isCompactWidget(e) &&
      ((e.ariaLabel !== undefined &&
        /\b(\d(\.\d)?|five|four) (out of|\/) 5|stars?\b|rating/i.test(e.ariaLabel)) ||
        /\b\d(\.\d)? (out of|\/) 5\b|\(\d+ reviews?\)|\b\d+ reviews?\b/i.test(e.text) ||
        e.classes.some((c) => /rating|stars|review/i.test(c))),
  );
  const seen = new Set<number>();
  return [...bySelector, ...byLabel].filter((e) =>
    seen.has(e.idx) ? false : (seen.add(e.idx), true),
  );
}

/** Variant selector controls on a product page. */
export function findVariantControls(page: PageView): {
  selects: ElementSnapshot[];
  radios: ElementSnapshot[];
  swatches: ElementSnapshot[];
} {
  const selects = page.selectVisible(
    'select[name^="options"], select[name="id"], variant-selects select, .product-form__input select, select.single-option-selector, select[data-option]',
  );
  const radios = page.select(
    'variant-radios input[type="radio"], .product-form__input input[type="radio"], input[type="radio"][name^="options"], input[type="radio"][name^="option"], fieldset input[type="radio"]',
  );
  const swatches = page.byClassOrId(
    /swatch|color-option|colour-option|variant-picker__option|option-value|variant-option/,
  );
  return { selects, radios, swatches };
}
