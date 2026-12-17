import type { CartState, ElementSnapshot } from '@storelens/shared';
import { IDX_ATTR, type CheckContext, type PageView } from '../context';
import {
  belongsToOtherProduct,
  formOf,
  isOtherProductsForm,
  isProductForm,
  isSellingPlanParam,
  ownProductText,
  primaryAddToCart,
  productTitle,
  subscriptionOwner,
} from './shopify';
import { offersOneTime, recurringOrderWording } from './text';

/*
 * A product form can hold a subscription plan before the shopper has chosen anything. These helpers
 * answer three questions about such a form, each from its own evidence: which plan the purchase
 * button submits, what the page says around the button, and what the cart held after the button was
 * pressed.
 */

/** A purchase button whose form holds a selling plan from the start, in a hidden field. */
export interface PresetPlan {
  button: ElementSnapshot;
  /** The plan the form submits; undefined when its fields name several, or one of them none. */
  id: string | undefined;
  /** The plan's name in Shopify's product data, when it has one. */
  name: string | undefined;
  /** Whether Shopify's product data lists it with recurring deliveries; null when it is not said. */
  recurring: boolean | null;
  /** The page also has plan fields shoppers can operate (radios, a select) for this product. */
  hasPlanControl: boolean;
}

export function presetPlan(page: PageView): PresetPlan | undefined {
  const button = primaryAddToCart(page);
  const form = button && formOf(page, button);
  if (!button || button.disabled || !form || isOtherProductsForm(page, form)) return undefined;

  const fields = page
    .select('[name*="selling_plan"]')
    .filter((e) => subscriptionOwner(page, e) !== 'other');
  const submitted = fields
    .filter(
      (e) =>
        e.tag === 'input' &&
        e.type === 'hidden' &&
        !e.disabled &&
        isSellingPlanParam(e) &&
        formOf(page, e)?.idx === form.idx &&
        page.$(`[${IDX_ATTR}="${e.idx}"]`).closest('fieldset[disabled]').length === 0,
    )
    .map((e) => e.value?.trim() ?? '');
  if (submitted.every((v) => v === '')) return undefined;

  const id = new Set(submitted).size === 1 ? submitted[0] : undefined;
  const listed = page.capture.product?.sellingPlans?.plans.find(
    (p) => p.id !== null && p.id === id,
  );
  return {
    button,
    id,
    name: listed?.name.replace(/\s+/g, ' ').trim() || undefined,
    recurring: listed?.recurring ?? null,
    hasPlanControl: fields.some((e) => e.type !== 'hidden'),
  };
}

type CartLine = CartState['items'][number];

/** What the cart held for this product once the test visit had pressed the purchase button. */
export type CartOutcome =
  /** A line of this product carries a plan; `page` is the capture that shows it. */
  | { kind: 'plan'; plan: NonNullable<CartLine['sellingPlan']>; line: CartLine; page: PageView }
  /** Pressing the button put this product in the cart without any plan. */
  | { kind: 'no_plan' }
  /** The cart was not read, or holds nothing that is certainly this product. */
  | { kind: 'unknown' };

/**
 * Reads the cart for the audited product only: a plan on another product's line says nothing about
 * this button. With `plan`, a line on that plan is preferred over one on another.
 */
export function cartOutcome(ctx: CheckContext, page: PageView, plan: PresetPlan): CartOutcome {
  const product = page.capture.product;
  const isOurs = (line: CartLine) =>
    product?.id !== undefined && line.productId !== undefined
      ? line.productId === product.id
      : product !== undefined && line.handle !== undefined && line.handle === product.handle;
  const drawer = ctx.page('cart_drawer', page.device);
  const cart = ctx.page('cart', page.device);

  // Only a press of the button adds a plan (our own request names a variant, never a plan), so a
  // plan on either capture came from the button.
  const held = [cart, drawer].flatMap((p) =>
    p ? (p.capture.cart?.items ?? []).filter(isOurs).map((line) => ({ line, page: p })) : [],
  );
  const withPlan = held.flatMap(({ line, page: p }) =>
    line.sellingPlan ? [{ kind: 'plan' as const, plan: line.sellingPlan, line, page: p }] : [],
  );
  const match = withPlan.find((w) => w.plan.id !== null && w.plan.id === plan.id) ?? withPlan[0];
  if (match) return match;

  // The cart read right after the press. The cart page may hold a product our own request added.
  const pressed = (drawer?.capture.cart?.items ?? []).filter(isOurs);
  return pressed.length > 0 && pressed.every((line) => line.sellingPlan === null)
    ? { kind: 'no_plan' }
    : { kind: 'unknown' };
}

/** Words on the page, with the element that holds them when the capture kept one. */
export interface Quote {
  text: string;
  el?: ElementSnapshot;
}

/** Words near the button that offer a one-time purchase. */
export interface OneTimeOffer extends Quote {
  /**
   * `choice`: something a shopper can select. `text`: plain words that nothing on the page makes
   * selectable. `unclear`: markup that a script may or may not turn into an option.
   */
  kind: 'choice' | 'text' | 'unclear';
  /** Whether it is selected as the page opens; null when its markup does not say. */
  selected: boolean | null;
}

export interface PurchaseTerms {
  /** Wording in the purchase area that says the order repeats. */
  near: Quote | undefined;
  /** The same wording found only outside the purchase area. */
  elsewhere: Quote | undefined;
  /** The page says it somewhere, and the capture does not show where. */
  unplaced: boolean;
  oneTime: OneTimeOffer | undefined;
}

/** How far below the purchase button wording still counts as part of the purchase area. */
const PURCHASE_AREA_BELOW_PX = 300;
/** The same limit in the page's text, for paragraphs the capture does not keep as elements. */
const PURCHASE_AREA_BELOW_CHARS = 400;

/**
 * What a shopper can read about the plan from the title to just under the purchase button, and
 * elsewhere on the page. Wording that belongs to another product, the site's header and footer, and
 * newsletter sign-ups do not count as the purchase area.
 */
export function purchaseTerms(page: PageView, plan: PresetPlan): PurchaseTerms {
  const { button } = plan;
  const planName = plan.name ?? '';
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
    return own !== undefined && !isProductForm(page, own);
  };
  // The capture gives an input its value as text. Shoppers never see that of a radio or checkbox.
  const isValueOnly = (e: ElementSnapshot) =>
    e.tag === 'input' && ['radio', 'checkbox', 'hidden'].includes(e.type ?? '');
  const texts = page.elements.filter(
    (e) =>
      e.visible &&
      e.text !== '' &&
      !isValueOnly(e) &&
      !signUp(e) &&
      !belongsToOtherProduct(page, e),
  );
  // A wrapper around the whole page also starts in the purchase area, so a match in it counts only
  // through the element that holds the words.
  const innermost = (found: ElementSnapshot[]) =>
    found.filter((m) => !found.some((o) => page.ancestorsOf(o).some((a) => a.idx === m.idx)));
  const quote = (el: ElementSnapshot): Quote => ({ text: says(el.text) ?? el.text, el });

  const mentions = innermost(texts.filter((e) => says(e.text) !== undefined));
  const nearby = mentions.find(inPurchaseArea);
  const offers = innermost(
    texts.filter((e) => inPurchaseArea(e) && e.text.length <= 100 && offersOneTime(e.text)),
  ).map((el) => ({ text: el.text, el, ...choiceKind(page, el, button) }));
  const oneTime =
    offers.find((o) => o.kind === 'choice') ??
    offers.find((o) => o.kind === 'unclear') ??
    offers[0];
  if (nearby) return { near: quote(nearby), elsewhere: undefined, unplaced: false, oneTime };

  // Long paragraphs are only in the page's text, which follows the order of the page. Small print
  // there counts from the title to just after the button.
  const pageText = ownProductText(page);
  const start = title?.text ? pageText.indexOf(title.text) : -1;
  const label = button.text === '' || start < 0 ? -1 : pageText.indexOf(button.text, start);
  if (label >= 0) {
    const area = pageText.slice(start, label + button.text.length + PURCHASE_AREA_BELOW_CHARS);
    const text = says(area);
    if (text !== undefined)
      return { near: { text }, elsewhere: undefined, unplaced: false, oneTime };
  }

  const el = mentions.find((e) => !page.inChrome(e)) ?? mentions[0];
  const text = says(el ? el.text : pageText);
  return {
    near: undefined,
    elsewhere: text === undefined ? undefined : { text, ...(el ? { el } : {}) },
    unplaced: label < 0 && text !== undefined && !el,
    oneTime,
  };
}

const CHOICE_SELECTOR =
  'label, button, select, option, a[href], summary, [onclick], [tabindex], [role="radio"], [role="option"], [role="tab"], [role="button"], [role="switch"], [role="checkbox"], [role="menuitemradio"]';
/** Names that page builders and apps give to the parts of a purchase option. */
const CHOICE_NAME_RE =
  /option|radio|toggle|switch|choice|choose|select|swatch|picker|(?:^|[-_])tab|purchase-?type|selling|subscri|one-?time/i;

/** Whether words are part of something a shopper can select, going by the page's markup. */
function choiceKind(
  page: PageView,
  el: ElementSnapshot,
  button: ElementSnapshot,
): Pick<OneTimeOffer, 'kind' | 'selected'> {
  const title = productTitle(page);
  const stops = [button, ...(title ? [title] : [])]
    .map((e) => `[${IDX_ATTR}="${e.idx}"]`)
    .join(', ');
  const start = page.$(`[${IDX_ATTR}="${el.idx}"]`);
  const inputs = 'input[type="radio"], input[type="checkbox"]';
  const isSelected = (node: typeof start): boolean | null => {
    const states = node.toArray().flatMap((n) => {
      const snap = page.elementFor(n as { attribs?: Record<string, string> });
      const at = page.$(n);
      return [
        snap?.checked,
        ...['aria-checked', 'aria-selected', 'aria-pressed'].map((a) => {
          const value = at.attr(a);
          return value === undefined ? undefined : value === 'true';
        }),
      ].filter((s) => s !== undefined);
    });
    return states.length === 0 ? null : states.includes(true);
  };

  let unclear = false;
  for (
    let node = start, depth = 0;
    node.length > 0 && depth < 6;
    node = node.parent(), depth += 1
  ) {
    // The whole purchase area holds other controls, so it says nothing about these words.
    if (node.find(stops).length > 0 || /^(?:form|main|body)$/i.test(String(node.prop('tagName'))))
      break;
    const id = node.attr('for');
    const own = node.find(inputs).add(node.filter(inputs));
    const named =
      id === undefined ? own : own.add(page.$(inputs).filter((_i, n) => n.attribs.id === id));
    if (named.length === 1) return { kind: 'choice', selected: isSelected(named) };
    if (named.length > 1) {
      unclear = true;
      break;
    }
    if (node.is(CHOICE_SELECTOR)) return { kind: 'choice', selected: isSelected(node) };
    const names = `${node.attr('class') ?? ''} ${node.attr('id') ?? ''}`;
    const scripted = Object.keys(node.attr() ?? {}).some(
      (a) => a.startsWith('data-') && a !== IDX_ATTR,
    );
    if (scripted || CHOICE_NAME_RE.test(names) || String(node.prop('tagName')).includes('-'))
      unclear = true;
  }
  return { kind: unclear ? 'unclear' : 'text', selected: null };
}
