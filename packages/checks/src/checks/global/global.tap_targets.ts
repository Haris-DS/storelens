import { MIN_TAP_TARGET_AA_PX, MIN_TAP_TARGET_PX } from '@storelens/shared';
import { defineCheck, result } from '../../define-check';
import type { PageView } from '../../context';
import { findAddToCartButtons } from '../../lib/shopify';
import { CHECKOUT_RE, QUICK_ADD_RE } from '../../lib/text';
import { tapTargetOk } from '../../lib/geometry';

/** Primary actions per page type that must be comfortably tappable. */
function primaryActions(page: PageView) {
  const actions: { label: string; el: ReturnType<PageView['elements']['at']> }[] = [];
  const header = page.header();
  // Header icon controls (menu, search, account, cart): buttons, or links with an aria-label /
  // no visible text. Text links such as a wordmark logo are excluded — their width makes up
  // for their height and they are not conversion-critical controls.
  const headerControls = header
    ? page
        .descendantsOf(header)
        .filter(
          (e) =>
            e.interactive &&
            e.visible &&
            (e.tag === 'button' || e.ariaLabel !== undefined || e.text.length <= 2),
        )
    : [];
  for (const el of headerControls.slice(0, 6)) {
    actions.push({
      label: el.ariaLabel ? `header “${el.ariaLabel}” control` : `header ${el.tag}`,
      el,
    });
  }
  if (page.pageType === 'product') {
    const atc = findAddToCartButtons(page)[0];
    if (atc) actions.push({ label: 'add-to-cart button', el: atc });
    for (const v of page
      .select('variant-radios label, .product-form__input label, fieldset label')
      .filter((e) => e.visible)
      .slice(0, 8)) {
      actions.push({ label: `variant option “${v.text}”`, el: v });
    }
  }
  if (page.pageType === 'cart' || page.pageType === 'cart_drawer') {
    const checkout = page.elements.find(
      (e) => e.visible && e.interactive && (CHECKOUT_RE.test(e.text) || e.name === 'checkout'),
    );
    if (checkout) actions.push({ label: 'checkout button', el: checkout });
    for (const q of page
      .select(
        'input[name^="updates"], .quantity__button, [name="plus"], [name="minus"], .cart-remove-button, .cart-item__remove, a[href*="quantity=0"]',
      )
      .filter((e) => e.visible)
      .slice(0, 6)) {
      actions.push({ label: 'cart quantity/remove control', el: q });
    }
  }
  if (page.pageType === 'collection') {
    for (const q of page.elements
      .filter((e) => e.visible && e.interactive && QUICK_ADD_RE.test(e.text) && e.tag === 'button')
      .slice(0, 4)) {
      actions.push({ label: 'quick-add button', el: q });
    }
  }
  return actions.filter(
    (a): a is { label: string; el: NonNullable<typeof a.el> } => a.el !== undefined && a.el.visible,
  );
}

export default defineCheck({
  id: 'global.tap_targets',
  category: 'mobile_ux',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Primary buttons are easy to tap on mobile (≥ 44 px)',
  whyItMatters:
    'Small buttons cause mis-taps and hesitation on phones, where most of your traffic is; the add-to-cart and checkout buttons must be thumb-sized.',
  fixGuide: {
    what: 'Make every primary action — header icons, add-to-cart, variant options, cart quantity and checkout buttons — at least 44 × 44 px on mobile.',
    why: 'Apple and Google both recommend 44–48 px minimum touch targets. Smaller targets measurably increase errors and slow shoppers down right before purchase.',
    steps: [
      'Open Online Store → Themes → Customize and switch to the mobile preview.',
      'Go to Theme settings → Buttons (in {{themeName}} this may be under “Buttons” or “Styles”) and increase button padding/height so buttons are at least 44 px tall.',
      'Select the Header section and choose a layout with larger icons if available; avoid “compact” header styles on mobile.',
      'For variant swatches: in the Product section’s variant picker settings choose “buttons/pills” rather than small swatches, or increase the swatch size setting.',
      'In the Cart section, enable the larger quantity selector if the theme offers it.',
      'Test on a real phone: every button should be tappable with a thumb without zooming.',
    ],
    freeOption: 'Theme editor button and header settings; no code required in current themes.',
    appOption:
      'Not needed. If your theme does not expose these settings, a theme developer can adjust button sizes in a short CSS change on a duplicate theme.',
    measure:
      'Add-to-cart rate and cart-to-checkout rate on mobile in Shopify Analytics, compared with desktop; the gap should narrow.',
  },
  evaluate(ctx) {
    const views = ctx.pages.filter((p) => p.device === 'mobile');
    if (views.length === 0) return result.notDetectable('No mobile page captures were available.');

    // Two tiers: under 24 px fails WCAG 2.2 AA and is genuinely hard to tap; 24–43 px meets the
    // legal minimum but is below Apple/Google's 44–48 px recommendation (a warning, not a fail).
    // Add to cart and checkout are held to 44 px: they are the controls that make the sale.
    const evidence = [];
    let checked = 0;
    let tooSmall = 0;
    let belowRecommended = 0;
    let criticalSmall = false;
    for (const view of views) {
      for (const { label, el } of primaryActions(view)) {
        checked += 1;
        if (tapTargetOk(el.box, MIN_TAP_TARGET_PX)) continue;
        const critical = /add-to-cart|checkout/.test(label);
        const aa = tapTargetOk(el.box, MIN_TAP_TARGET_AA_PX);
        if (!aa) tooSmall += 1;
        else belowRecommended += 1;
        if (critical) criticalSmall = true;
        if (evidence.length < 8) {
          evidence.push(
            view.evidenceFor(
              el,
              aa
                ? `The ${label} on the ${view.pageType} page is ${el.box.w}×${el.box.h} px — below the recommended ${MIN_TAP_TARGET_PX} px for the most important buttons.`
                : `The ${label} on the ${view.pageType} page is ${el.box.w}×${el.box.h} px — below the ${MIN_TAP_TARGET_AA_PX} px accessibility minimum (WCAG 2.2 AA).`,
            ),
          );
        }
      }
    }

    if (checked === 0)
      return result.notDetectable(
        'No primary action buttons could be identified on the mobile pages.',
      );

    const first = views[0];
    if (!first) return result.notDetectable('No mobile page captures were available.');
    if (tooSmall === 0 && belowRecommended === 0) {
      return result.pass(
        [
          first.evidenceMetric(
            { name: 'Primary tap targets checked', value: checked },
            `${checked} primary buttons/controls checked on mobile; all are at least ${MIN_TAP_TARGET_PX} px.`,
          ),
        ],
        { summary: `${checked} primary tap targets checked; all large enough.` },
      );
    }
    if (criticalSmall || tooSmall / checked >= 0.3) {
      return result.fail(evidence, {
        summary: criticalSmall
          ? `The add-to-cart or checkout button is smaller than ${MIN_TAP_TARGET_PX} px on mobile.`
          : `${tooSmall} of ${checked} primary controls are under ${MIN_TAP_TARGET_AA_PX} px (hard to tap).`,
      });
    }
    return result.warning(evidence, {
      summary:
        tooSmall > 0
          ? `${tooSmall} of ${checked} primary controls are under ${MIN_TAP_TARGET_AA_PX} px; ${belowRecommended} more are under the recommended ${MIN_TAP_TARGET_PX} px.`
          : `${belowRecommended} of ${checked} primary controls are under the recommended ${MIN_TAP_TARGET_PX} px.`,
    });
  },
});
