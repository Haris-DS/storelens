import { defineCheck, result } from '../../define-check';
import { looksLikePrice } from '../../lib/prices';
import { findAddToCartButtons, primaryAddToCart, productTitle } from '../../lib/shopify';
import { ADD_TO_CART_RE, clip } from '../../lib/text';

/** Names themes and apps give the bar that follows the shopper with the buy button. */
const STICKY_BAR_NAME_RE = /sticky-?(atc|add|cart|buy|bar)|product-sticky|sticky-product/i;

/** Buttons that do something else than buying: closing the bar, or opening the cart or a chat. */
const NOT_BUYING_RE =
  /^\W*(close|dismiss|menu|search|chat( with us)?|contact( us)?|help|(view |go to |your )?(cart|bag|basket)|(proceed to )?check ?out)\W*$/i;

export default defineCheck({
  id: 'pdp.sticky_atc',
  category: 'mobile_ux',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 3,
  title: 'Sticky add-to-cart bar on mobile product pages',
  whyItMatters:
    'Shoppers read reviews and descriptions far down the page; a sticky bar lets them buy the moment they decide instead of scrolling back up.',
  fixGuide: {
    what: 'Add a sticky bar at the bottom of mobile product pages showing the product name, price and an Add to cart button once the main button scrolls out of view.',
    why: 'Long mobile product pages separate the decision moment (after reading reviews) from the action (the button at the top). A sticky button closes that gap and typically lifts mobile add-to-cart rate.',
    steps: [
      'Open Online Store → Themes → Customize → Products → Default product.',
      'Select the Product information section and look for a “Sticky add to cart” / “Enable sticky product form” setting (available in many themes; check Theme settings → Product if not in the section).',
      'If {{themeName}} has no such setting, install a sticky add-to-cart app from the Shopify App Store and enable its app embed under Customize → Theme settings → App embeds.',
      'Configure the bar to show the product title, price and selected variant, and to appear only after the main button scrolls off-screen.',
      'Keep the bar height under 72px and make sure it does not overlap a chat widget or cookie banner on mobile.',
      'Test on a phone: scroll to the reviews and tap the sticky button; the product must be added with the selected variant.',
    ],
    freeOption: 'Built-in sticky add-to-cart setting in many current themes.',
    appOption:
      'A sticky add-to-cart app (category: conversion / sticky bar) — most have a free tier.',
    measure:
      'Mobile add-to-cart rate on product pages (Shopify Analytics, filtered by device), 2 weeks before vs after.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile');
    if (!page) return result.notDetectable('The mobile product page could not be captured.');

    const buttons = findAddToCartButtons(page);
    if (buttons.length === 0 && !page.dom.hasProductForm) {
      return result.notDetectable('No add-to-cart button was found on the captured product page.');
    }

    // Sticky = an ATC button inside a fixed/sticky ancestor, or a fixed/sticky bar that mentions add-to-cart.
    const stickyButton = buttons.find((b) => b.fixedAncestor);
    const stickyBar = page.elements.find(
      (e) =>
        (e.position === 'fixed' || e.position === 'sticky') &&
        e.box.h >= 40 &&
        e.box.h <= 160 &&
        e.box.w >= page.viewport.width * 0.6 &&
        (ADD_TO_CART_RE.test(e.text) ||
          e.classes.some((c) => /sticky|fixed/i.test(c)) ||
          (e.id !== undefined && /sticky/i.test(e.id))) &&
        page
          .descendantsOf(e)
          .some(
            (d) =>
              d.interactive &&
              (ADD_TO_CART_RE.test(d.text) ||
                (d.ariaLabel !== undefined && ADD_TO_CART_RE.test(d.ariaLabel))),
          ),
    );

    // Themes often render the sticky bar hidden until scroll; a hidden sticky element with an ATC is still a pass (lower confidence).
    const hiddenSticky = page.elements.find(
      (e) =>
        !e.visible &&
        (e.position === 'fixed' ||
          e.position === 'sticky' ||
          e.classes.some((c) => STICKY_BAR_NAME_RE.test(c))) &&
        page.descendantsOf(e).some((d) => ADD_TO_CART_RE.test(d.text) || d.name === 'add'),
    );

    if (stickyButton) {
      return result.pass([
        page.evidenceFor(
          stickyButton,
          'A sticky add-to-cart button is present on the mobile product page.',
        ),
      ]);
    }
    if (stickyBar) {
      return result.pass([
        page.evidenceFor(
          stickyBar,
          'A sticky bar with an add-to-cart button is present on the mobile product page.',
        ),
      ]);
    }
    if (hiddenSticky) {
      return result.pass(
        [
          page.evidenceFor(
            hiddenSticky,
            'A sticky add-to-cart bar exists (shown after scrolling).',
          ),
        ],
        { confidence: 0.7 },
      );
    }

    // A bar can lead to the options first, with a label of its own ("Choose your size"). Its name,
    // and the product's name or price next to the button, tell it from other fixed bars.
    const title = productTitle(page)?.text;
    for (const bar of page.elements) {
      const named =
        bar.classes.some((c) => STICKY_BAR_NAME_RE.test(c)) ||
        (bar.id !== undefined && STICKY_BAR_NAME_RE.test(bar.id));
      if (!named || (bar.position !== 'fixed' && bar.position !== 'sticky')) continue;
      if (bar.visible && (bar.box.h > 160 || bar.box.w < page.viewport.width * 0.6)) continue;
      const inside = page.descendantsOf(bar);
      const button = inside.find(
        (d) =>
          (d.tag === 'button' || d.tag === 'a' || d.role === 'button') &&
          /\p{L}{2}/u.test(d.text) &&
          !NOT_BUYING_RE.test(d.text),
      );
      const showsProduct = [bar, ...inside].some(
        (d) =>
          d.idx !== button?.idx &&
          (looksLikePrice(d.text) || (title !== undefined && title !== '' && d.text === title)),
      );
      if (!button || !showsProduct) continue;
      return result.pass(
        [
          page.evidenceFor(
            bar,
            `A sticky bar for this product has the button “${clip(button.text, 40)}”. It does not say “Add to cart”, so it may lead to the purchase options instead of adding the product.`,
          ),
        ],
        { summary: `Sticky bar with the button “${clip(button.text, 40)}”.`, confidence: 0.7 },
      );
    }

    const primary = primaryAddToCart(page);
    const evidence = primary
      ? [
          page.evidenceFor(
            primary,
            'The only add-to-cart button scrolls away with the page; no sticky bar was found.',
          ),
        ]
      : [page.evidenceMissing('No sticky add-to-cart bar was found on the mobile product page.')];
    return result.fail(evidence, { summary: 'No sticky add-to-cart on mobile.' });
  },
});
