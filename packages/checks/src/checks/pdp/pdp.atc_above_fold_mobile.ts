import { defineCheck, result } from '../../define-check.js';
import { findAddToCartButtons, primaryAddToCart } from '../../lib/shopify.js';
import { isFullyAboveFold } from '../../lib/geometry.js';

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
  version: 1,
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
    const screens = (atc.box.y / vp.height).toFixed(1);

    if (fully) {
      return result.pass(
        [
          page.evidenceFor(
            atc,
            `The add-to-cart button (“${atc.text}”) is fully visible in the first mobile screen (top at ${atc.box.y}px of ${vp.height}px).`,
          ),
        ],
        {
          summary: 'Add to cart is visible without scrolling.',
        },
      );
    }
    if (partially || distance <= vp.height * 0.4) {
      return result.warning(
        [
          page.evidenceFor(
            atc,
            `The add-to-cart button sits ${distance}px below the first mobile screen (${screens} screens down).`,
          ),
        ],
        {
          summary: `Add to cart is just below the fold (${distance}px).`,
        },
      );
    }
    return result.fail(
      [
        page.evidenceFor(
          atc,
          `The add-to-cart button is ${distance}px below the first mobile screen — about ${screens} screens down.`,
        ),
      ],
      {
        summary: `Add to cart is ${screens} screens below the fold on mobile.`,
      },
    );
  },
});
