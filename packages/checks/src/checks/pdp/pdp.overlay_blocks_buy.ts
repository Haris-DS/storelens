import { defineCheck, result } from '../../define-check';
import { findAddToCartButtons } from '../../lib/shopify';

const KIND_LABEL = {
  chat: 'chat bubble',
  cookie_bar: 'cookie banner',
  sticky_bar: 'sticky bar',
  other: 'floating element',
} as const;

export default defineCheck({
  id: 'pdp.overlay_blocks_buy',
  category: 'mobile_ux',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'Nothing covers the Add to cart button on mobile (chat bubbles, cookie bars, widgets)',
  whyItMatters:
    'When a chat bubble or banner sits on top of Add to cart, the tap opens the widget instead of adding the product — shoppers think the button is broken.',
  fixGuide: {
    what: 'Move or hide the floating element on product pages so it never overlaps the Add to cart button.',
    why: 'Every mis-tap on the most important button of the store is a lost add-to-cart.',
    steps: [
      'In the chat/widget app settings, set a mobile offset (e.g. 90px from the bottom) or move it to the left side.',
      'Hide the widget on product pages on mobile if it cannot be moved.',
      'Make the cookie banner a small bottom bar that closes on “Accept” and remembers the choice.',
    ],
    freeOption: 'Position / visibility settings in the widget app.',
    appOption: 'None needed.',
    measure: 'Mobile add-to-cart rate on product pages, 2 weeks before vs after.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile');
    if (!page) return result.notDetectable('The mobile product page could not be captured.');
    const covered = page.capture.overlays?.atcCoveredBy;
    if (covered === undefined)
      return result.notDetectable('The Add to cart button could not be tested on mobile.');
    const atc = findAddToCartButtons(page)[0];
    if (covered === null) {
      const note =
        'Nothing covered the Add to cart button when we scrolled it into view on mobile.';
      return result.pass([atc ? page.evidenceFor(atc, note) : page.evidenceMissing(note)]);
    }
    const what = KIND_LABEL[covered.kind];
    const note = `A ${what} (“${covered.label}”) covers the Add to cart button on mobile.`;
    return result.fail([atc ? page.evidenceFor(atc, note) : page.evidenceMissing(note)], {
      summary: `A ${what} sits on top of Add to cart on mobile, so taps can miss the button.`,
    });
  },
});
