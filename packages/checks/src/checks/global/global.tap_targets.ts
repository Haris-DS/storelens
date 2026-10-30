import { MIN_TAP_TARGET_PX } from '@storelens/shared';
import { defineCheck, result } from '../../define-check.js';
import type { PageView } from '../../context.js';
import { findAddToCartButtons } from '../../lib/shopify.js';
import { CHECKOUT_RE, QUICK_ADD_RE } from '../../lib/text.js';
import { tapTargetOk } from '../../lib/geometry.js';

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

    const evidence = [];
    let checked = 0;
    let small = 0;
    for (const view of views) {
      for (const { label, el } of primaryActions(view)) {
        checked += 1;
        if (!tapTargetOk(el.box, MIN_TAP_TARGET_PX)) {
          small += 1;
          if (evidence.length < 8) {
            evidence.push(
              view.evidenceFor(
                el,
                `The ${label} on the ${view.pageType} page is ${el.box.w}×${el.box.h} px — below the ${MIN_TAP_TARGET_PX} px minimum.`,
              ),
            );
          }
        }
      }
    }

    if (checked === 0)
      return result.notDetectable(
        'No primary action buttons could be identified on the mobile pages.',
      );

    const first = views[0];
    if (small === 0 && first) {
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
    const summary = `${small} of ${checked} primary tap targets are smaller than ${MIN_TAP_TARGET_PX} px.`;
    const ratio = small / checked;
    if (ratio >= 0.5 || evidence.some((e) => /add-to-cart|checkout/.test(e.note)))
      return result.fail(evidence, { summary });
    return result.warning(evidence, { summary });
  },
});
