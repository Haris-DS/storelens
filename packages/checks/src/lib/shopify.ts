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

/** Trailing digits of a Shopify id: `123`, `"123"` or `gid://shopify/Product/123`. */
function numericId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== 'string') return undefined;
  return /(\d{3,})\s*$/.exec(value)?.[1];
}

/** The id of the product a page sells: from `/products/<handle>.js`, else `ShopifyAnalytics`. */
export function pageProductId(page: PageView): string | undefined {
  return numericId(page.capture.product?.id) ?? numericId(page.dom.shopify?.productId);
}

const FORM_PRODUCT_ID_ATTRS = ['data-productid', 'data-product-id', 'data-product'] as const;

/** The product a form adds to the cart, when the form says (attribute or `product-id` input). */
function formProductId(page: PageView, form: ElementSnapshot): string | undefined {
  for (const attr of FORM_PRODUCT_ID_ATTRS) {
    const id = numericId(form.attrs[attr]);
    if (id) return id;
  }
  const input = page
    .descendantsOf(form)
    .find((e) => e.tag === 'input' && (e.name === 'product-id' || e.name === 'product_id'));
  return numericId(input?.value);
}

/** The nearest form that contains an element. */
function formOf(page: PageView, el: ElementSnapshot): ElementSnapshot | undefined {
  return page.ancestorsOf(el).find((a) => a.tag === 'form');
}

interface ProductForms {
  /** Every product form on the page. */
  all: ElementSnapshot[];
  /** Forms that add the page's own product. Empty when no form says which product it adds. */
  own: ElementSnapshot[];
  /** Forms that say they add another product (recommendation and pack-size cards). */
  other: Set<number>;
}

const productFormsCache = new WeakMap<PageView, ProductForms>();

/**
 * The page's product forms, split by the product they add. When the page's product id is known,
 * a form that names a different product is another product's, even if the page's own form was
 * not captured. Without the page's id (older captures) or a form's id (themes that leave it
 * out), the form counts as the page's, as before.
 */
function productForms(page: PageView): ProductForms {
  const cached = productFormsCache.get(page);
  if (cached) return cached;
  const all = page.select(PRODUCT_FORM_SELECTOR).filter((e) => e.tag === 'form');
  const pageId = pageProductId(page);
  const ids = new Map(all.map((f) => [f.idx, formProductId(page, f)]));
  const own = pageId ? all.filter((f) => ids.get(f.idx) === pageId) : [];
  const other = new Set(
    pageId
      ? all
          .filter((f) => ids.get(f.idx) !== undefined && ids.get(f.idx) !== pageId)
          .map((f) => f.idx)
      : [],
  );
  const out = { all, own, other };
  productFormsCache.set(page, out);
  return out;
}

/** Class names of purchase buttons, including builder stand-ins (`addToCart`, `cart-submit`). */
const PURCHASE_CLASS_RE =
  /(^|[-_])(add-?to-?cart|addtocart|atc|cart-?submit|product-form__submit|buy-?button|purchase-?button)([-_]|$)/i;

/** Purchase labels that only count inside a product form (a newsletter also says "Subscribe"). */
const IN_FORM_PURCHASE_LABEL_RE =
  /^\s*(subscribe( now| (&|and) save)?|start (my |your )?subscription|order now|get (it|yours)( now)?|shop now)\s*$/i;

/** A visible control inside a product form that looks like its purchase button. */
function isStandIn(e: ElementSnapshot): boolean {
  if (!e.visible || !e.interactive) return false;
  const clickable =
    e.tag === 'a' ||
    e.tag === 'button' ||
    e.role === 'button' ||
    (e.tag === 'input' && (e.type === 'submit' || e.type === 'button'));
  if (!clickable) return false;
  const label = e.text || e.ariaLabel || e.value || '';
  return (
    e.classes.some((c) => PURCHASE_CLASS_RE.test(c)) ||
    (e.id !== undefined && PURCHASE_CLASS_RE.test(e.id)) ||
    'data-add-to-cart' in e.attrs ||
    ADD_TO_CART_RE.test(label) ||
    IN_FORM_PURCHASE_LABEL_RE.test(label)
  );
}

/**
 * The visible add-to-cart button(s) on a page, topmost first. Buttons in another product's form
 * are left out. When the page's product form shows no button of its own, a visible control inside
 * it that looks like one counts instead: page builders often hide the theme's submit button and
 * show a link that submits the form by script.
 */
export function findAddToCartButtons(page: PageView): ElementSnapshot[] {
  const forms = productForms(page);
  const inOtherProductForm = (e: ElementSnapshot) => {
    const form = formOf(page, e);
    return form !== undefined && forms.other.has(form.idx);
  };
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
    if (seen.has(el.idx) || inOtherProductForm(el)) continue;
    seen.add(el.idx);
    out.push(el);
  }

  const purchaseForms =
    forms.own.length > 0 ? forms.own : forms.all.filter((f) => !forms.other.has(f.idx));
  for (const form of purchaseForms) {
    if (out.some((b) => formOf(page, b)?.idx === form.idx)) continue;
    const standIn = page.descendantsOf(form).filter(isStandIn).sort(byPosition)[0];
    if (standIn && !seen.has(standIn.idx)) {
      seen.add(standIn.idx);
      out.push(standIn);
    }
  }
  return out.sort(byPosition);
}

/**
 * The primary add-to-cart button: in the page's own product form when that form is identified,
 * else the first in-flow button. Sticky bars are ignored unless nothing else is found.
 */
export function primaryAddToCart(page: PageView): ElementSnapshot | undefined {
  const buttons = findAddToCartButtons(page);
  const own = new Set(productForms(page).own.map((f) => f.idx));
  const inOwnForm = (b: ElementSnapshot) => {
    const form = formOf(page, b);
    return form !== undefined && own.has(form.idx);
  };
  return (
    buttons.find((b) => !b.fixedAncestor && inOwnForm(b)) ??
    buttons.find((b) => !b.fixedAncestor) ??
    buttons[0]
  );
}

/** Whether the page has a product form whose purchase button was not visible when captured. */
export function hasProductFormWithoutButton(page: PageView): boolean {
  const forms = productForms(page);
  const candidates =
    forms.own.length > 0 ? forms.own : forms.all.filter((f) => !forms.other.has(f.idx));
  return candidates.length > 0 && findAddToCartButtons(page).length === 0;
}

/**
 * Visible purchase buttons in forms that say they add a different product than the page's, such
 * as pack-size or recommendation cards, with the product each adds. They are never taken for the
 * page's own button.
 */
export function otherProductButtons(
  page: PageView,
): { button: ElementSnapshot; productId: string }[] {
  const forms = productForms(page);
  return forms.all
    .filter((f) => forms.other.has(f.idx))
    .flatMap((form) => {
      const productId = formProductId(page, form) ?? '';
      return page
        .descendantsOf(form)
        .filter(
          (e) =>
            isStandIn(e) ||
            (e.visible && e.tag === 'button' && (e.type === 'submit' || e.name === 'add')),
        )
        .map((button) => ({ button, productId }));
    })
    .sort((a, b) => byPosition(a.button, b.button));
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
