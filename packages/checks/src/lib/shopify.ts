import type { ElementSnapshot, SellingPlans } from '@storelens/shared';
import { IDX_ATTR, type PageView } from '../context';
import { looksLikePrice, parsePrice } from './prices';
import { ADD_TO_CART_RE, ONE_TIME_RE, recurringOrderWording, SOLD_OUT_RE } from './text';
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

/**
 * Whose a subscription option or offer on a product page is: the page's own product's, another
 * product's, or `unclear` when the capture does not settle it.
 */
export type OfferOwner = 'own' | 'other' | 'unclear';

interface Offer {
  owner: OfferOwner;
  /** Set when the page left the owner open and the product's listed selling plans settled it. */
  settledByPlans?: { planName: string | undefined };
}

/**
 * What Shopify's product data says about the product's selling plans:
 * `subscription`: it lists a plan with recurring deliveries; `name` is that plan's name.
 * `none`: it lists no plan. Some subscription apps do not use Shopify's plans, so this is no proof
 * that the product has no subscription.
 * `one_off`: every listed plan is marked as a single delivery, as pre-orders are.
 * `unknown`: the data is missing, cut short or does not say.
 */
export type ListedPlans =
  { kind: 'subscription'; name: string | undefined } | { kind: 'none' | 'one_off' | 'unknown' };

export function listedPlans(page: PageView): ListedPlans {
  const listed = page.capture.product?.sellingPlans;
  if (!listed) return { kind: 'unknown' };
  if (listed.count === 0) return { kind: 'none' };
  const recurring = listed.plans.filter((p) => p.recurring === true);
  if (recurring.length > 0) {
    return { kind: 'subscription', name: recurring.find((p) => p.name !== '')?.name };
  }
  const complete = listed.plans.length === listed.count;
  return complete && listed.plans.every((p) => p.recurring === false)
    ? { kind: 'one_off' }
    : { kind: 'unknown' };
}

/** Shopify's own cart parameter for a plan: `selling_plan` or `items[0][selling_plan]`. */
const SELLING_PLAN_PARAM_RE = /(^|\[)selling_plan\]?$/;

/** Whether a field is Shopify's selling-plan parameter, rather than an app's own field. */
function isSellingPlanParam(e: ElementSnapshot): boolean {
  return SELLING_PLAN_PARAM_RE.test(e.name ?? '');
}

/** The plans a selling-plan field can submit: its value, or the values of its options. */
function planIdsIn(page: PageView, e: ElementSnapshot): string[] {
  if (!isSellingPlanParam(e)) return [];
  const node = page.$(`[${IDX_ATTR}="${e.idx}"]`);
  const values = node.is('select')
    ? node
        .find('option')
        .toArray()
        .map((o) => page.$(o).attr('value'))
    : [node.attr('value')];
  return values.filter((v): v is string => v !== undefined && /^\d{1,20}$/.test(v));
}

/**
 * Whether a field is Shopify's selling-plan parameter but names no plan: a hidden field a script
 * fills, or the one-time choice.
 */
export function isEmptySellingPlanField(page: PageView, e: ElementSnapshot): boolean {
  return isSellingPlanParam(e) && planIdsIn(page, e).length === 0;
}

/**
 * Whose plans these ids are, going by the product's listed plans. A field offers one product's
 * plans, so ids that are all listed for the product make it the product's, provided one of them
 * is a subscription, and ids that are all missing from a complete list make it another product's.
 * Anything else settles nothing.
 */
function ownerByListedPlans(
  listed: SellingPlans | undefined,
  ids: string[],
): Required<Offer> | undefined {
  if (!listed || ids.length === 0) return undefined;
  const matched = listed.plans.filter((p) => p.id !== null && ids.includes(p.id));
  if (ids.every((id) => matched.some((p) => p.id === id))) {
    const plan = matched.find((p) => p.recurring === true);
    return plan && { owner: 'own', settledByPlans: { planName: plan.name || undefined } };
  }
  const complete = listed.plans.length === listed.count && listed.plans.every((p) => p.id !== null);
  return matched.length === 0 && complete
    ? { owner: 'other', settledByPlans: { planName: undefined } }
    : undefined;
}

interface PageProducts {
  /** Elements that show another product than the page's. */
  other: Set<number>;
  /** Whether the page's own purchase button was captured. */
  purchaseArea: boolean;
  offerOf: (el: ElementSnapshot) => Offer;
}

const pageProductsCache = new WeakMap<PageView, PageProducts>();

/**
 * Which parts of a product page belong to which product.
 *
 * Other products' elements are recommendation and related sections, cards that link to one other
 * product, and cards around a form that adds another product. A container holding the page's
 * title, its own product form or its purchase button is never one of them, so the page's own
 * price and offers are kept. A card around a link also stops short of the page's own purchase
 * details (its price and the selling-plan fields that name its form): an ordinary link to another
 * product (“Prefer chocolate?”) among them does not make them that product's.
 *
 * A selling-plan field says that a product has a subscription, not which product. Its form
 * settles that. A field without a form is another product's inside that product's own section.
 * In the page's purchase area it is the page's, unless a link to another product stands next to
 * it: a card's options and the page's own options beside a flavour link look the same there. The
 * plans Shopify lists for the product can settle those; otherwise the answer is `unclear`.
 */
function pageProducts(page: PageView): PageProducts {
  const cached = pageProductsCache.get(page);
  if (cached) return cached;

  const $ = page.$;
  type Node = ReturnType<typeof $>;
  const forms = productForms(page);
  const ownHandle = page.capture.product?.handle?.toLowerCase() ?? productHandle(page.url);
  const title = productTitle(page);
  const atc = primaryAddToCart(page);

  const selectorOf = (idxs: Iterable<number>) =>
    [...idxs].map((i) => `[${IDX_ATTR}="${i}"]`).join(', ');
  const nodeOf = (idx: number): Node => $(selectorOf([idx]));
  const holds = (node: Node, selector: string) =>
    selector !== '' && (node.is(selector) || node.find(selector).length > 0);
  const pageLevel = (node: Node) => {
    const tag = String(node.prop('tagName') ?? '').toLowerCase();
    return tag === '' || PAGE_LEVEL_TAGS.has(tag);
  };
  const within = (node: Node, container: Node) => {
    const target: unknown = container.get(0);
    return [...node.toArray(), ...node.parents().toArray()].some((n) => n === target);
  };
  /** The containers of a node below page level, innermost first. */
  const containersOf = (node: Node): Node[] => {
    const out: Node[] = [];
    for (let n = node.parent(); n.length > 0 && !pageLevel(n); n = n.parent()) out.push(n);
    return out;
  };
  const mark = (node: Node, into: Set<number>) => {
    for (const n of [...node.toArray(), ...node.find(`[${IDX_ATTR}]`).toArray()]) {
      const raw = (n as { attribs?: Record<string, string> }).attribs?.[IDX_ATTR];
      const idx = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);
      if (Number.isFinite(idx)) into.add(idx);
    }
  };
  const order = new Map<unknown, number>(
    $('*')
      .toArray()
      .map((n, i) => [n, i]),
  );
  const at = (node: Node) => order.get(node.get(0)) ?? -1;

  const inNamedSection = (node: Node) => {
    const names = [...String(node.attr('class') ?? '').split(/\s+/), String(node.attr('id') ?? '')];
    const tag = String(node.prop('tagName') ?? '').toLowerCase();
    return tag.includes('-') || names.some((c) => c !== '' && OTHER_PRODUCTS_NAME_RE.test(c));
  };
  const namedSections = $(OTHER_PRODUCTS_SELECTOR)
    .toArray()
    .map((n) => $(n))
    .filter((node) => inNamedSection(node) && !pageLevel(node));
  const otherLinks: { node: Node; handle: string }[] = [];
  if (ownHandle) {
    $('a[href]').each((_i, a) => {
      const handle = productHandle($(a).attr('href'));
      if (handle && handle !== ownHandle) otherLinks.push({ node: $(a), handle });
    });
  }
  const otherLinkNodes = new Set<unknown>(otherLinks.map((l) => l.node.get(0)));

  // The page's own purchase form or button. One that stands with another product, in a section of
  // its own without the page's title or price, is that product's: the page's was not captured.
  const productPrice = pricesNamedByProduct(page);
  const standsWithOtherProduct = (idx: number) => {
    const around = containersOf(nodeOf(idx));
    const ownParts = selectorOf([
      ...(title ? [title.idx] : []),
      ...page.elements
        .filter((e) => e.visible && e.text.length <= 40 && productPrice(e.text))
        .map((e) => e.idx),
    ]);
    if (around.some((node) => holds(node, ownParts))) return false;
    return around.some(
      (node) =>
        namedSections.some((s) => s.get(0) === node.get(0)) ||
        node
          .find('a[href]')
          .toArray()
          .some((a) => otherLinkNodes.has(a)),
    );
  };
  const purchase = new Set<number>(forms.own.map((f) => f.idx));
  let purchaseArea = false;
  if (atc) {
    const form = formOf(page, atc);
    const idx = form && !forms.other.has(form.idx) ? form.idx : atc.idx;
    purchaseArea = purchase.has(idx) || !standsWithOtherProduct(idx);
    if (purchaseArea) purchase.add(idx);
  }
  const ownSelector = selectorOf([...purchase, ...(title ? [title.idx] : [])]);
  const holdsOwn = (node: Node) => holds(node, ownSelector);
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
  const other = new Set<number>();
  for (const node of namedSections) if (!holdsOwn(node)) mark(node, other);
  // Sections and cards that say themselves which product they show.
  const identified = new Set(other);

  // Cards around forms that add another product (pack-size and upsell cards).
  const notOther = selectorOf(forms.all.filter((f) => !forms.other.has(f.idx)).map((f) => f.idx));
  for (const idx of forms.other) {
    const node = nodeOf(idx);
    if (node.length === 0) continue;
    mark(
      growCard(node, (parent) => notOther === '' || parent.find(notOther).length === 0) ?? node,
      identified,
    );
  }

  /** The form a field submits with: the one its `form` attribute names, else the one around it. */
  const formFor = (e: ElementSnapshot) => {
    const named = nodeOf(e.idx).attr('form');
    if (named === undefined) return formOf(page, e);
    return page.elements.find((f) => f.tag === 'form' && f.id === named);
  };
  const plans = page.select('[name*="selling_plan"]');
  const ownPlans = plans.filter((e) => {
    const form = formFor(e);
    return form !== undefined && purchase.has(form.idx);
  });

  const inOtherLink = (e: ElementSnapshot) =>
    nodeOf(e.idx)
      .closest('a[href]')
      .toArray()
      .some((a) => otherLinkNodes.has(a));
  const inOtherForm = (e: ElementSnapshot) => {
    const form = formOf(page, e);
    return form !== undefined && forms.other.has(form.idx);
  };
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
        !other.has(e.idx) &&
        !inOtherForm(e) &&
        !inOtherLink(e),
    )
    .sort((a, b) => a.idx - b.idx);
  const namedPrice = prices.find((e) => productPrice(e.text));
  const ownPrice = namedPrice ?? prices[0];

  // Cards that link to exactly one other product.
  const details = selectorOf([...(ownPrice ? [ownPrice.idx] : []), ...ownPlans.map((e) => e.idx)]);
  const handlesIn = (node: Node) =>
    new Set(
      node
        .find('a[href]')
        .toArray()
        .map((a) => productHandle($(a).attr('href')))
        .filter((h): h is string => h !== undefined),
    );
  for (const { node, handle } of otherLinks) {
    const card = growCard(node, (parent) => {
      if (holds(parent, details)) return false;
      const handles = handlesIn(parent);
      return handles.size === 1 && handles.has(handle);
    });
    // A link whose surroundings are the page's own is only that link (unless it is the page's
    // own purchase control).
    if (card) mark(card, other);
    else if (!holdsOwn(node)) mark(node, other);
  }
  for (const idx of identified) other.add(idx);

  // The purchase area: the smallest container with the title and the page's own form or button.
  // Without one below page level, everything between the two; without a purchase form or button,
  // the title's own section.
  const titleNode = title ? nodeOf(title.idx) : undefined;
  const purchaseNodes = [...purchase].map(nodeOf).filter((n) => n.length > 0);
  const area = ((): Node | undefined => {
    const start = titleNode ?? purchaseNodes[0];
    if (!start) return undefined;
    if (!titleNode || purchaseNodes.length === 0) return containersOf(start).at(-1);
    const titleSelector = selectorOf([title?.idx ?? -1]);
    return purchaseNodes
      .map((n) => containersOf(n).find((c) => holds(c, titleSelector)))
      .filter((c): c is Node => c !== undefined)
      .sort((a, b) => at(b) - at(a))[0];
  })();
  const flat = titleNode ? [titleNode, ...purchaseNodes].map(at) : [];
  const inArea = (node: Node) =>
    area
      ? within(node, area)
      : flat.length > 1 && at(node) > Math.min(...flat) && at(node) < Math.max(...flat);

  // Links to other products that could be what a nearby option belongs to: not those in sections
  // and cards that say which product they show, nor those inside the page's own form.
  const purchaseSelector = selectorOf(purchase);
  const rivals = otherLinks
    .map((l) => l.node)
    .filter(
      (n) =>
        !identified.has(Number(n.attr(IDX_ATTR) ?? Number.NaN)) &&
        (purchaseSelector === '' || n.closest(purchaseSelector).length === 0),
    );
  // What separates an option from such a link: the page's title, price, purchase form and the
  // plans that name it. A price counts when the product data names it or it comes before any link.
  const between = (from: number, to: number, pos: number) =>
    pos > Math.min(from, to) && pos < Math.max(from, to);
  const ownPriceKnown =
    ownPrice !== undefined &&
    (ownPrice === namedPrice ||
      !rivals.some((n) =>
        between(titleNode ? at(titleNode) : -1, at(nodeOf(ownPrice.idx)), at(n)),
      ));
  const anchors = [
    ...(titleNode ? [at(titleNode)] : []),
    ...purchaseNodes.map(at),
    ...(ownPrice && ownPriceKnown ? [at(nodeOf(ownPrice.idx))] : []),
    ...ownPlans.map((e) => at(nodeOf(e.idx))),
  ];
  const separated = (a: Node, b: Node) => anchors.some((pos) => between(at(a), at(b), pos));

  const planOwnerOnPage = (e: ElementSnapshot): OfferOwner => {
    const form = formFor(e);
    if (form && forms.other.has(form.idx)) return 'other';
    if (form && purchase.has(form.idx)) return 'own';
    if (identified.has(e.idx)) return 'other';
    if (form && !standsWithOtherProduct(form.idx)) return other.has(e.idx) ? 'other' : 'own';
    const node = nodeOf(e.idx);
    if (!inArea(node) && other.has(e.idx)) return 'other';
    const section = containersOf(node).at(-1);
    const near = inArea(node)
      ? rivals.filter(inArea)
      : rivals.filter((n) => section !== undefined && within(n, section));
    return near.some((n) => !separated(node, n)) ? 'unclear' : 'own';
  };
  /** The plans a field names; for the empty "one-time" radio, those of the radios it goes with. */
  const planIdsFor = (e: ElementSnapshot): string[] => {
    const ids = planIdsIn(page, e);
    if (ids.length > 0 || e.type !== 'radio') return ids;
    const naming = plans.filter(
      (p) => p.type === 'radio' && p.name === e.name && planIdsIn(page, p).length > 0,
    );
    const node = nodeOf(e.idx);
    const around = containersOf(node).find((c) => holds(c, selectorOf(naming.map((p) => p.idx))));
    return around
      ? naming
          .map((p) => ({ p, at: nodeOf(p.idx) }))
          .filter((n) => within(n.at, around) && !separated(node, n.at))
          .flatMap((n) => planIdsIn(page, n.p))
      : [];
  };
  const planOffer = (e: ElementSnapshot): Offer => {
    const owner = planOwnerOnPage(e);
    if (owner !== 'unclear') return { owner };
    const listed = ownerByListedPlans(page.capture.product?.sellingPlans, planIdsFor(e));
    // Without the page's own purchase button, the page is not shown to sell the option's plan.
    return listed && (listed.owner === 'other' || purchaseArea) ? listed : { owner };
  };
  const copyOffer = (e: ElementSnapshot): Offer => {
    if (identified.has(e.idx) || inOtherForm(e)) return { owner: 'other' };
    const form = formOf(page, e);
    if (form && purchase.has(form.idx)) return { owner: 'own' };
    const node = nodeOf(e.idx);
    const inOtherCard = other.has(e.idx);
    if (inOtherCard && !inArea(node)) return { owner: 'other' };
    // Copy goes with the option it describes: the nearest one in the closest container with any.
    const planSelector = selectorOf(plans.map((p) => p.idx));
    const around = [node, ...containersOf(node)].find((c) => holds(c, planSelector));
    if (around) {
      const nearest = plans
        .filter((p) => within(nodeOf(p.idx), around))
        .map((plan) => ({ plan, distance: Math.abs(at(nodeOf(plan.idx)) - at(node)) }))
        .sort((a, b) => a.distance - b.distance)[0];
      if (nearest && !separated(node, nodeOf(nearest.plan.idx))) {
        const offer = planOffer(nearest.plan);
        // Another product's card in the page's own column says nothing about the copy around it.
        // Copy beside an option that only the listed plans call another product's stays open.
        const says = offer.owner !== 'other' || !holdsOwn(around);
        if (says && (!inOtherCard || offer.settledByPlans)) return offer;
        if (!says && offer.settledByPlans) return { owner: 'unclear' };
      }
    }
    if (inOtherCard) return { owner: 'unclear' };
    const beside = rivals.filter((n) => n.parent().get(0) === node.parent().get(0));
    const unclear = inArea(node) && beside.some((n) => !separated(node, n));
    return { owner: unclear ? 'unclear' : 'own' };
  };

  const planIdxs = new Set(plans.map((p) => p.idx));
  const out: PageProducts = {
    other,
    purchaseArea,
    offerOf: (e) => (planIdxs.has(e.idx) ? planOffer(e) : copyOffer(e)),
  };
  pageProductsCache.set(page, out);
  return out;
}

/** Whether a price text is the page's own price or compare-at price, going by its product data. */
function pricesNamedByProduct(page: PageView): (text: string) => boolean {
  const product = page.capture.product;
  const amounts = product
    ? [product.price, product.compareAtPrice].filter((a): a is number => a !== null && a > 0)
    : [];
  return (text) => {
    if (amounts.length === 0 || !looksLikePrice(text)) return false;
    const value = parsePrice(text);
    return value !== null && amounts.includes(Math.round(value * 100));
  };
}

/**
 * Whether an element belongs to another product shown on the page (a recommendation, related or
 * pack-size card) rather than to the product the page sells. Checks that quote the page's price or
 * offers leave these out.
 */
export function belongsToOtherProduct(page: PageView, el: ElementSnapshot): boolean {
  if (pageProducts(page).other.has(el.idx)) return true;
  // The HTML snapshot may be cut short on very large pages; forms still say which product they add.
  const form = formOf(page, el);
  return form !== undefined && productForms(page).other.has(form.idx);
}

/** Whose a subscription option (a `selling_plan` field) or a piece of subscription copy is. */
export function subscriptionOwner(page: PageView, el: ElementSnapshot): OfferOwner {
  return pageProducts(page).offerOf(el).owner;
}

/**
 * Set when the page did not say whose a subscription option is and Shopify's product data did: the
 * option offers a plan listed for the product (`planName`, when it has one), or only plans that
 * are not.
 */
export function settledByListedPlans(
  page: PageView,
  el: ElementSnapshot,
): { planName: string | undefined } | undefined {
  return pageProducts(page).offerOf(el).settledByPlans;
}

/** How far below the purchase button wording still counts as part of the purchase area. */
const PURCHASE_AREA_BELOW_PX = 300;
/** The same limit in the page's text, for paragraphs the capture does not keep as elements. */
const PURCHASE_AREA_BELOW_CHARS = 400;

/** A subscription that the page's purchase button starts without the shopper choosing it. */
export interface UnannouncedPlan {
  button: ElementSnapshot;
  /** The plan's name in Shopify's product data, when it has one. */
  name: string | undefined;
  /** Subscription wording outside the purchase area: the only place the page mentions it. */
  mention: { text: string; el?: ElementSnapshot } | undefined;
}

/**
 * Finds a purchase button whose form already holds a subscription plan while nothing visible around
 * it says so. All of this has to be certain, else the answer is undefined:
 * - the button's own form has a hidden Shopify `selling_plan` field holding a plan that the
 *   product's data lists with recurring deliveries;
 * - the page has no plan control (radio, select, checkbox) that could be this product's;
 * - no visible text from the title to just under the button mentions a subscription, a delivery
 *   schedule, the plan's name or a one-time choice.
 */
export function unannouncedPlan(page: PageView): UnannouncedPlan | undefined {
  const listed = page.capture.product?.sellingPlans;
  const button = primaryAddToCart(page);
  const form = button && formOf(page, button);
  if (!listed || !button || button.disabled || !form) return undefined;
  if (productForms(page).other.has(form.idx)) return undefined;

  const fields = page
    .select('[name*="selling_plan"]')
    .filter((e) => subscriptionOwner(page, e) !== 'other');
  const submitted = fields.filter(
    (e) =>
      e.tag === 'input' &&
      e.type === 'hidden' &&
      !e.disabled &&
      isSellingPlanParam(e) &&
      formOf(page, e)?.idx === form.idx &&
      page.$(`[${IDX_ATTR}="${e.idx}"]`).closest('fieldset[disabled]').length === 0,
  );
  if (submitted.length === 0 || fields.some((e) => e.type !== 'hidden')) return undefined;
  const plans = submitted.map((e) =>
    listed.plans.find((p) => p.id !== null && p.recurring === true && p.id === e.value?.trim()),
  );
  const plan = plans[0];
  if (!plan || plans.some((p) => p === undefined)) return undefined;

  const planName = plan.name.replace(/\s+/g, ' ').trim();
  const says = (text: string): string | undefined =>
    planName.length > 3 && text.toLowerCase().includes(planName.toLowerCase())
      ? planName
      : recurringOrderWording(text);
  const title = productTitle(page);
  const top = Math.min(title?.box.y ?? button.box.y, button.box.y);
  const bottom = button.box.y + button.box.h + PURCHASE_AREA_BELOW_PX;
  const inPurchaseArea = (e: ElementSnapshot) =>
    !page.inChrome(e) && (e.fixedAncestor || (e.box.y + e.box.h > top && e.box.y < bottom));
  // A sign-up form's "Subscribe" button is about e-mails.
  const signUp = (e: ElementSnapshot) => {
    const own = e.tag === 'form' ? e : formOf(page, e);
    return own !== undefined && !productForms(page).all.some((f) => f.idx === own.idx);
  };
  const texts = page.elements.filter(
    (e) => e.visible && e.text !== '' && !signUp(e) && !belongsToOtherProduct(page, e),
  );
  // A wrapper around the whole page also starts in the purchase area, so a match in it counts only
  // through the element that holds the words.
  const innermost = (found: ElementSnapshot[]) =>
    found.filter((m) => !found.some((o) => page.ancestorsOf(o).some((a) => a.idx === m.idx)));

  const mentions = innermost(texts.filter((e) => says(e.text) !== undefined));
  if (mentions.some(inPurchaseArea)) return undefined;
  if (texts.some((e) => inPurchaseArea(e) && e.text.length <= 100 && ONE_TIME_RE.test(e.text))) {
    return undefined;
  }

  // Long paragraphs are only in the page's text, which follows the order of the page. Small print
  // there counts from the title to just after the button.
  const pageText = ownProductText(page);
  const start = title?.text ? pageText.indexOf(title.text) : -1;
  const label = button.text === '' || start < 0 ? -1 : pageText.indexOf(button.text, start);
  if (label < 0) {
    if (says(pageText) !== undefined && mentions.length === 0) return undefined;
  } else {
    const area = pageText.slice(start, label + button.text.length + PURCHASE_AREA_BELOW_CHARS);
    if (says(area) !== undefined) return undefined;
  }

  const el = mentions.find((e) => !page.inChrome(e)) ?? mentions[0];
  const text = says(el ? el.text : pageText);
  return {
    button,
    name: planName || undefined,
    mention: text === undefined ? undefined : { text, ...(el ? { el } : {}) },
  };
}

/** Whether the page's own purchase button was captured, rather than only another product's. */
export function hasOwnPurchaseArea(page: PageView): boolean {
  return pageProducts(page).purchaseArea;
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

/** Star-rating and review-summary badges, by review app or common theme class. */
const RATING_BADGE_SELECTOR =
  '.jdgm-prev-badge, .jdgm-widget, .loox-rating, .yotpo-bottomline, .yotpo-widget-instance, .stamped-badge, .stamped-product-reviews-badge, .okeReviews, .oke-sr, .ruk_rating_snippet, .trustpilot-widget, .fera-productReviewsSummary, .junip-product-summary, .spr-badge, .spr-starrating, [data-rating], [itemprop="aggregateRating"], .rating, .star-rating, .stars, .product-rating, .reviews-badge, .review-badge';

/** Elements that look like a star rating / review summary widget. */
export function findRatingWidgets(page: PageView): ElementSnapshot[] {
  const bySelector = page.selectVisible(RATING_BADGE_SELECTOR).filter(isCompactWidget);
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

/** Headings that introduce customers' own photos and videos. */
const CUSTOMER_MEDIA_RE =
  /\b(?:real (?:customers?|people|results)|customer (?:photos?|pictures|videos?|stories)|hear (?:it )?from (?:our|real)|(?:video )?testimonials?|tag us|shared by (?:you|our))\b|(?:^|\s)#[a-z]\w{2,}/i;

/** Headings and the small labels above them, by tag or class. */
const LABEL_CLASS_RE = /title|heading|eyebrow|subtitle|kicker|overline/i;

/**
 * A customer photo or video outside a reviews app: media of a useful size whose own section is
 * introduced as customers' content ("Real customers", "Hear from our community"). The section is
 * the innermost container with a heading or label before the media, so the brand's own pictures
 * under another heading do not count.
 */
export function findCustomerMedia(
  page: PageView,
): { media: ElementSnapshot; heading: string } | undefined {
  const title = productTitle(page);
  const isLabel = (e: ElementSnapshot) =>
    e.visible &&
    e.text !== '' &&
    e.text.length <= 80 &&
    (/^h[1-6]$/.test(e.tag) || e.classes.some((c) => LABEL_CLASS_RE.test(c)));
  for (const media of page.elements) {
    if (media.tag !== 'video' && media.tag !== 'img') continue;
    if (!media.visible || media.box.w < 100 || media.box.h < 100) continue;
    if (page.inChrome(media) || belongsToOtherProduct(page, media)) continue;
    // Plain wrappers are only in the HTML, so the sections are read from there.
    for (const node of page.$(`[${IDX_ATTR}="${media.idx}"]`).parents().toArray()) {
      const container = page.$(node);
      if (container.is('main, body, html')) break;
      const inside = container
        .find(`[${IDX_ATTR}]`)
        .toArray()
        .map((n) => page.elementFor(n as { attribs?: Record<string, string> }))
        .filter((e): e is ElementSnapshot => e !== undefined);
      // Past its own section the media would borrow the page's other headings.
      if (title && inside.some((e) => e.idx === title.idx)) break;
      const labels = inside.filter((e) => e.idx < media.idx && isLabel(e));
      if (labels.length === 0) continue;
      const heading = labels.find((e) => CUSTOMER_MEDIA_RE.test(e.text));
      if (heading) return { media, heading: heading.text };
      break;
    }
  }
  return undefined;
}

/** Classes of star and rating elements. A "review" class alone can be a quote or its author. */
const STAR_CLASS_RE = /(^|[-_])(star|rating)s?([-_]|$)/i;

/**
 * Whether a rating widget shows a star rating or a review count, rather than other parts of a
 * review: a quote, the name under it or a "Read reviews" link.
 */
export function showsStarRating(page: PageView, widget: ElementSnapshot): boolean {
  if (
    widget.ariaLabel !== undefined &&
    /\b(\d(\.\d)?|five|four) (out of|\/) 5|stars?\b|rating/i.test(widget.ariaLabel)
  ) {
    return true;
  }
  const text = widget.text.trim();
  if (
    /[★⭐☆]|\b\d([.,]\d)? ?(out of|\/) ?5\b|\b\d[\d.,]*k?\+? (verified |customer )*(reviews?|ratings?)\b/i.test(
      text,
    )
  ) {
    return true;
  }
  const bare = text === '' || /^\(?\d[\d.,]*k?\+?\)?$/i.test(text);
  if (
    bare &&
    widget.classes.some((c) => STAR_CLASS_RE.test(c) || (text !== '' && /review/i.test(c)))
  )
    return true;
  return page.select(RATING_BADGE_SELECTOR).some((e) => e.idx === widget.idx);
}

/**
 * The products a page shows as cards, by link, and whether each shows a price: inside the card's
 * link, or within reach of one of the links to that product (a picture and a name often link
 * separately). Prices in the header, such as a free-shipping threshold, are not card prices.
 */
export function productCards(page: PageView): {
  cards: Map<string, { links: ElementSnapshot[]; priced: boolean }>;
  prices: ElementSnapshot[];
} {
  const prices = page.elements.filter(
    (e) => e.visible && e.text.length <= 40 && looksLikePrice(e.text) && !page.inChrome(e),
  );
  const priceParents = new Set(prices.flatMap((p) => page.ancestorsOf(p).map((a) => a.idx)));
  const cards = new Map<string, { links: ElementSnapshot[]; priced: boolean }>();
  for (const link of page.linksMatching(/\/products\/[^/?#]+/, { visibleOnly: true })) {
    const key = link.href?.split('?')[0] ?? '';
    const card = cards.get(key) ?? { links: [], priced: false };
    card.links.push(link);
    card.priced ||=
      priceParents.has(link.idx) ||
      prices.some(
        (p) => Math.abs(p.box.y - link.box.y) <= 320 && Math.abs(p.box.x - link.box.x) <= 400,
      );
    cards.set(key, card);
  }
  return { cards, prices };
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
