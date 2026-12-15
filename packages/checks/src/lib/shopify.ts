import type { ElementSnapshot } from '@storelens/shared';
import { IDX_ATTR, type PageView } from '../context';
import { looksLikePrice, parsePrice } from './prices';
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

/** Elements that list other products: recommendation, related and complementary sections. */
const OTHER_PRODUCTS_SELECTOR =
  'product-recommendations, complementary-products, recently-viewed-products, [class*="related"], [class*="ecommend"], [class*="omplementary"], [class*="ross-sell"], [class*="rosssell"], [class*="ecently-viewed"], [class*="lso-like"], [id*="related"], [id*="ecommend"]';

/** One class or id naming such a section (`related-products`, `product-recommendations`). */
const OTHER_PRODUCTS_NAME_RE =
  /(^|[-_])(related|recommend(ed|ations?)?|complementary|cross-?sells?|recently-viewed|(you-may-)?also-(like|bought))([-_]|$)/i;

/** Containers never treated as one product's card. */
const PAGE_LEVEL_TAGS = new Set(['html', 'body', 'main']);

/** How many levels a product card may extend above its link or form. */
const CARD_DEPTH = 6;

/** The product handle in a `/products/<handle>` link, lowercased. */
function productHandle(href: string | undefined): string | undefined {
  const raw = href ? /\/products\/([^/?#.]+)/i.exec(href)?.[1] : undefined;
  if (!raw) return undefined;
  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

const otherProductCache = new WeakMap<PageView, Set<number>>();

/**
 * Elements that show another product than the page's: recommendation and related sections, cards
 * that link to one other product, and cards around a form that adds another product. A container
 * holding the page's title, its own product form or its purchase button is never one of them, so
 * the page's own price and offers are kept. A card around a link also stops short of the page's
 * own purchase details (its price and its own selling-plan fields): an ordinary link to another
 * product (“Prefer chocolate?”) among them does not make them that product's.
 */
function otherProductElements(page: PageView): Set<number> {
  const cached = otherProductCache.get(page);
  if (cached) return cached;
  const out = new Set<number>();
  otherProductCache.set(page, out);

  const $ = page.$;
  const forms = productForms(page);
  const ownHandle = page.capture.product?.handle?.toLowerCase() ?? productHandle(page.url);

  const ownIdx = new Set<number>(forms.own.map((f) => f.idx));
  const title = productTitle(page);
  if (title) ownIdx.add(title.idx);
  const atc = primaryAddToCart(page);
  if (atc) {
    const form = formOf(page, atc);
    ownIdx.add(form && !forms.other.has(form.idx) ? form.idx : atc.idx);
  }
  const ownSelector = [...ownIdx].map((i) => `[${IDX_ATTR}="${i}"]`).join(', ');
  type Node = ReturnType<typeof $>;
  const holdsOwn = (node: Node) =>
    ownSelector !== '' && (node.is(ownSelector) || node.find(ownSelector).length > 0);
  const pageLevel = (node: Node) => {
    const tag = String(node.prop('tagName') ?? '').toLowerCase();
    return tag === '' || PAGE_LEVEL_TAGS.has(tag);
  };
  const mark = (node: Node) => {
    for (const n of [...node.toArray(), ...node.find(`[${IDX_ATTR}]`).toArray()]) {
      const raw = (n as { attribs?: Record<string, string> }).attribs?.[IDX_ATTR];
      const idx = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);
      if (Number.isFinite(idx)) out.add(idx);
    }
  };
  /** The largest container above `start` (at most CARD_DEPTH levels) that `fits`. */
  const growCard = (start: Node, fits: (node: Node) => boolean): Node | undefined => {
    let card: Node | undefined;
    let node = start;
    for (let depth = 0; depth < CARD_DEPTH; depth += 1) {
      const parent = node.parent();
      if (parent.length === 0 || pageLevel(parent) || holdsOwn(parent) || !fits(parent)) break;
      card = parent;
      node = parent;
    }
    return card;
  };

  // Recommendation, related and complementary sections.
  $(OTHER_PRODUCTS_SELECTOR).each((_i, n) => {
    const node = $(n);
    const names = [...String(node.attr('class') ?? '').split(/\s+/), String(node.attr('id') ?? '')];
    const tag = String(node.prop('tagName') ?? '').toLowerCase();
    const named =
      tag.includes('-') || names.some((c) => c !== '' && OTHER_PRODUCTS_NAME_RE.test(c));
    if (named && !pageLevel(node) && !holdsOwn(node)) mark(node);
  });

  // Cards that link to exactly one other product.
  if (ownHandle) {
    const inOtherLink = (e: ElementSnapshot) =>
      $(`[${IDX_ATTR}="${e.idx}"]`)
        .closest('a[href]')
        .toArray()
        .some((a) => {
          const h = productHandle((a as { attribs?: Record<string, string> }).attribs?.href);
          return h !== undefined && h !== ownHandle;
        });
    const inOtherForm = (e: ElementSnapshot) => {
      const form = formOf(page, e);
      return form !== undefined && forms.other.has(form.idx);
    };
    const notOthers = (e: ElementSnapshot) => !out.has(e.idx) && !inOtherForm(e) && !inOtherLink(e);
    // The page's own price: the first price after the title that the product data names (its
    // price or compare-at price), else the first price after the title.
    const after = title?.idx ?? -1;
    const prices = page.elements
      .filter(
        (e) =>
          e.visible &&
          e.idx > after &&
          e.text.length <= 40 &&
          looksLikePrice(e.text) &&
          notOthers(e),
      )
      .sort((a, b) => a.idx - b.idx);
    const product = page.capture.product;
    const amounts = product
      ? [product.price, product.compareAtPrice].filter((a): a is number => a !== null && a > 0)
      : [];
    const named = (e: ElementSnapshot) => {
      const value = parsePrice(e.text);
      return value !== null && amounts.includes(Math.round(value * 100));
    };
    const ownPrice = prices.find(named) ?? prices[0];
    const selectorOf = (els: ElementSnapshot[]) =>
      els.map((e) => `[${IDX_ATTR}="${e.idx}"]`).join(', ');
    const holds = (node: Node, selector: string) =>
      selector !== '' && (node.is(selector) || node.find(selector).length > 0);

    // A selling-plan field says that a product has a subscription, not which product: a
    // recommendation card can hold one too. Outside the page's own form (already a boundary), it
    // is the page's own when its `form` attribute names that form.
    const ownForms = [...ownIdx].map((i) => $(`form[${IDX_ATTR}="${i}"]`)).filter((f) => f.length);
    const ownFormIds = new Set(ownForms.map((f) => f.attr('id')).filter((id) => id));
    const formAttr = (e: ElementSnapshot) => $(`[${IDX_ATTR}="${e.idx}"]`).attr('form');
    const plans = page.select('[name*="selling_plan"]').filter(notOthers);
    const details = selectorOf([
      ...(ownPrice ? [ownPrice] : []),
      ...plans.filter((e) => ownFormIds.has(formAttr(e))),
    ]);
    // One that names no form, but sits between the page's title and buy form or beside them, is
    // the page's own too, unless it comes with a picture: a card shows its product, while a link
    // among the purchase options is only text.
    const titleSelector = title ? selectorOf([title]) : '';
    const columns = ownForms
      .map((f) => {
        let node = f;
        while (node.length > 0 && !pageLevel(node) && !holds(node, titleSelector))
          node = node.parent();
        return node;
      })
      .filter((node) => node.length > 0 && !pageLevel(node));
    const loosePlans = selectorOf(
      plans.filter(
        (e) =>
          formAttr(e) === undefined &&
          formOf(page, e) === undefined &&
          columns.some((c) => c.find(selectorOf([e])).length > 0),
      ),
    );

    const handlesIn = (node: Node) =>
      new Set(
        node
          .find('a[href]')
          .toArray()
          .map((a) => productHandle((a as { attribs?: Record<string, string> }).attribs?.href))
          .filter((h): h is string => h !== undefined),
      );
    $('a[href]').each((_i, n) => {
      const handle = productHandle($(n).attr('href'));
      if (!handle || handle === ownHandle) return;
      const fits = (node: Node) => {
        if (holds(node, details)) return false;
        const handles = handlesIn(node);
        return handles.size === 1 && handles.has(handle);
      };
      let card = growCard($(n), fits);
      if (card && holds(card, loosePlans) && card.find('img').length === 0)
        card = growCard($(n), (node) => fits(node) && !holds(node, loosePlans));
      // A link whose surroundings are the page's own is only that link (unless it is the page's
      // own purchase control).
      if (card) mark(card);
      else if (!holdsOwn($(n))) mark($(n));
    });
  }

  // Cards around forms that add another product (pack-size and upsell cards).
  const otherForms = forms.all.filter((f) => forms.other.has(f.idx));
  const formSelector = (idxs: number[]) => idxs.map((i) => `[${IDX_ATTR}="${i}"]`).join(', ');
  const notOther = formSelector(forms.all.filter((f) => !forms.other.has(f.idx)).map((f) => f.idx));
  for (const form of otherForms) {
    const node = $(`[${IDX_ATTR}="${form.idx}"]`);
    if (node.length === 0) continue;
    mark(growCard(node, (parent) => notOther === '' || parent.find(notOther).length === 0) ?? node);
  }
  return out;
}

/**
 * Whether an element belongs to another product shown on the page (a recommendation, related or
 * pack-size card) rather than to the product the page sells. Checks that quote the page's price or
 * offers leave these out.
 */
export function belongsToOtherProduct(page: PageView, el: ElementSnapshot): boolean {
  if (otherProductElements(page).has(el.idx)) return true;
  // The HTML snapshot may be cut short on very large pages; forms still say which product they add.
  const form = formOf(page, el);
  return form !== undefined && productForms(page).other.has(form.idx);
}

/**
 * The page's visible text without the text of other products' cards, so wording about another
 * product (its name, size or offer) is not read as this product's. Pages that show no other
 * product get their text unchanged.
 */
export function ownProductText(page: PageView): string {
  const text = page.bodyText.replace(/\s+/g, ' ');
  const nodes = page.textNodes({
    maxChars: 200,
    maxHeight: Number.POSITIVE_INFINITY,
    includeChrome: true,
  });
  // The innermost text elements, in page order: a wrapper's text is matched through its parts.
  const ids = new Set(nodes.map((n) => n.idx));
  const wrappers = new Set<number>();
  for (const n of nodes)
    for (const a of page.ancestorsOf(n)) if (ids.has(a.idx)) wrappers.add(a.idx);
  const leaves = nodes.filter((n) => !wrappers.has(n.idx)).sort((a, b) => a.idx - b.idx);
  if (!leaves.some((n) => belongsToOtherProduct(page, n))) return text;

  // Find each piece after the previous one, so a card's "30 servings" is cut where the card is,
  // not where the product's own description says the same words.
  const cuts: [number, number][] = [];
  let cursor = 0;
  for (const leaf of leaves) {
    const piece = leaf.text.replace(/\s+/g, ' ').trim();
    const at = piece === '' ? -1 : text.indexOf(piece, cursor);
    if (at < 0) continue;
    cursor = at + piece.length;
    if (belongsToOtherProduct(page, leaf)) cuts.push([at, cursor]);
  }
  let out = '';
  let from = 0;
  for (const [start, end] of cuts) {
    out += `${text.slice(from, start)} `;
    from = end;
  }
  return out + text.slice(from);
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
