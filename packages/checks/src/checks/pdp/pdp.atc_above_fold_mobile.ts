import { defineCheck, result } from '../../define-check';
import {
  findAddToCartButtons,
  hasProductFormWithoutButton,
  otherProductButtons,
  primaryAddToCart,
} from '../../lib/shopify';
import { ADD_TO_CART_RE } from '../../lib/text';
import { isFullyAboveFold } from '../../lib/geometry';

export default defineCheck({
  id: 'pdp.atc_above_fold_mobile',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 5,
  defaultEffort: 2,
  version: 2,
  title: 'Add-to-cart button is visible without scrolling on mobile',
  whyItMatters:
    'On a phone the first screen is all many shoppers see; if the price and add-to-cart button are below it, a share of ready buyers never acts.',
  fixGuide: {
    what: 'Make the price and the Add to cart button appear within the first screen on mobile product pages (or at least within one short scroll), without shrinking the main image to a thumbnail.',
    why: 'Mobile product pages that keep the buy button off-screen rely on shoppers scrolling past a gallery. Those who do not scroll are lost, and those who do are slowed down right at the decision moment.',
    steps: [
      'Open Online Store → Themes → Customize → Products → Default product and switch to mobile preview.',
      'Select the Product information section. In the media settings of {{themeName}}, set the mobile gallery layout to “Show thumbnails” or “Hide second image”, and set media size to “Small” or “Medium” so the gallery does not fill the whole screen.',
      'In the block list, move Price directly under Title, and move the Buy buttons block right after Price (drag blocks to reorder). Move Variant picker just above Buy buttons.',
      'Remove or collapse blocks that sit between the title and the button on mobile (long text, vendor, SKU, share buttons). Put them below the buttons or inside collapsible rows.',
      'Reduce the Announcement bar to one line and the header to a compact layout so more of the product fits above the fold.',
      'If the layout still pushes the button down, enable a sticky add-to-cart bar (see the “Sticky add-to-cart” finding).',
    ],
    freeOption: 'Reordering blocks and resizing media in the theme editor — no app needed.',
    appOption:
      'A sticky add-to-cart app (category: conversion / sticky bar) keeps the button on screen regardless of layout, but fix the layout first.',
    measure:
      'Mobile add-to-cart rate for product page sessions (Shopify Analytics → Online store conversion → Added to cart, filtered by device).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile');
    if (!page) return result.notDetectable('The mobile product page could not be captured.');

    const atc = primaryAddToCart(page);
    if (!atc) {
      if (hasProductFormWithoutButton(page)) {
        return result.notDetectable(
          'The product form was captured, but its purchase button was not visible, so its position could not be measured. Some page builders show the button only after a script runs.',
        );
      }
      const others = otherProductButtons(page);
      if (others.length > 0) {
        const ids = [...new Set(others.map((o) => o.productId).filter(Boolean))];
        const [first] = others;
        const what =
          others.length === 1 && first
            ? `The only visible purchase button (“${buttonLabel(first.button)}”) is in a form for another product${ids.length ? ` (ID ${ids[0]})` : ''}`
            : `The visible purchase buttons are in forms for other products${ids.length ? ` (IDs ${ids.join(', ')})` : ''}`;
        return result.notDetectable(
          `The page’s own purchase button was not found in the capture. ${what}, so ${others.length === 1 ? 'it was' : 'they were'} not measured.`,
        );
      }
      if (findAddToCartButtons(page).length === 0 && !page.dom.hasProductForm) {
        return result.notDetectable(
          'No add-to-cart button or product form was found on the page we captured.',
        );
      }
      return result.notDetectable('The add-to-cart button could not be located.');
    }

    const vp = page.viewport;
    const fully = isFullyAboveFold(atc.box, vp);
    const partially = atc.aboveFold;
    const distance = Math.max(0, atc.box.y + atc.box.h - vp.height);
    const screensDown = (atc.box.y / vp.height).toFixed(1);
    const screensBelow = (distance / vp.height).toFixed(1);
    const label = buttonLabel(atc);
    // "Add to cart" in summaries; the control's own words when it says something else.
    const name = ADD_TO_CART_RE.test(label) ? 'Add to cart' : `The “${label}” button`;

    if (fully) {
      return result.pass(
        [
          page.evidenceFor(
            atc,
            `The purchase button (“${label}”) is fully visible in the first mobile screen (top at ${atc.box.y}px of ${vp.height}px).`,
          ),
        ],
        {
          summary: `${name} is visible without scrolling.`,
        },
      );
    }
    if (partially || distance <= vp.height * 0.4) {
      return result.warning(
        [
          page.evidenceFor(
            atc,
            `The purchase button (“${label}”) ends ${distance}px below the first mobile screen; its top is ${screensDown} screens down the page.`,
          ),
        ],
        {
          summary: `${name} is just below the fold (${distance}px).`,
        },
      );
    }
    return result.fail(
      [
        page.evidenceFor(
          atc,
          `The purchase button (“${label}”) ends ${distance}px below the first mobile screen; its top is ${screensDown} screens down the page.`,
        ),
      ],
      {
        summary: `${name} is ${screensBelow} screens below the fold on mobile.`,
      },
    );
  },
});

/** The words on a button, for evidence notes. */
function buttonLabel(el: { text: string; ariaLabel?: string; value?: string }): string {
  const label = (el.text || el.ariaLabel || el.value || '').replace(/\s+/g, ' ').trim();
  return label.length > 0 ? label.slice(0, 60) : 'purchase';
}
