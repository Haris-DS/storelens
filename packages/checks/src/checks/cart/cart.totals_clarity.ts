import { defineCheck, result } from '../../define-check.js';
import { CHECKOUT_RE } from '../../lib/text.js';
import { verticalGap } from '../../lib/geometry.js';

const TOTALS_NOTE_RE =
  /\b(tax(es)? (included|calculated|and shipping)|shipping (calculated|is calculated|and taxes|costs?|is free|free)|(including|incl\.?|excluding|excl\.?) (vat|tax)|duties|free (shipping|delivery)|calculated at checkout)\b/i;

export default defineCheck({
  id: 'cart.totals_clarity',
  category: 'cart_checkout',
  pageType: 'cart',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Cart states shipping and tax expectations before checkout',
  whyItMatters:
    'Unexpected costs at checkout are the top reason carts are abandoned; a one-line note about shipping and taxes next to the subtotal prevents the surprise.',
  fixGuide: {
    what: 'Under the cart subtotal, state how shipping and taxes will be handled: e.g. “Free shipping over $75 · Taxes calculated at checkout” or “Shipping from $4.99 · VAT included”.',
    why: 'Shoppers compare the subtotal to what they expect to pay. If the first time they see shipping cost is the checkout, many leave. A clear expectation keeps them going.',
    steps: [
      'Decide the exact sentence that is true for most of your customers (check Settings → Shipping and delivery and Settings → Taxes and duties).',
      'Open Online Store → Themes → Customize → Cart. In {{themeName}} the Subtotal block has a “Taxes and shipping” text that reads “Taxes and shipping calculated at checkout” by default — edit it under Theme settings → Cart or in the Cart section to include your free-shipping threshold or flat rate.',
      'Repeat for the Cart drawer section.',
      'If you include tax in prices (Settings → Taxes and duties → “Include tax in prices”), make sure the note says “Tax included”.',
      'Show the free-shipping progress bar as well (see the related finding) so the shipping expectation is visual.',
    ],
    freeOption: 'Edit the theme’s cart text settings — no app needed.',
    appOption:
      'Not needed. A shipping calculator app (category: shipping) can show exact rates by postcode in the cart for complex shipping setups.',
    measure:
      'Cart → checkout and checkout completion rates (Shopify Analytics → Online store conversion funnel).',
  },
  evaluate(ctx) {
    const pages = [
      ctx.page('cart', 'mobile'),
      ctx.page('cart_drawer', 'mobile'),
      ctx.page('cart', 'desktop'),
      ctx.page('cart_drawer', 'desktop'),
    ].filter((p) => p !== undefined);
    if (pages.length === 0) return result.notDetectable('The cart could not be captured.');

    for (const page of pages) {
      const checkout = page.elements.find(
        (e) => e.visible && e.interactive && (CHECKOUT_RE.test(e.text) || e.name === 'checkout'),
      );
      const notes = page
        .textNodes()
        .filter((e) => !e.interactive && e.text.length >= 8 && TOTALS_NOTE_RE.test(e.text));
      const near = checkout ? notes.filter((n) => verticalGap(checkout.box, n.box) <= 300) : notes;
      const note = near[0] ?? notes[0];
      if (note) {
        const specific = /\$|€|£|\d|free/i.test(note.text);
        const ev = [
          page.evidenceFor(
            note,
            `Totals note in the ${page.pageType === 'cart_drawer' ? 'cart drawer' : 'cart'}: “${note.text}”.`,
          ),
        ];
        if (specific)
          return result.pass(ev, { summary: `Shipping/tax note: “${note.text.slice(0, 80)}”.` });
        return result.warning(ev, {
          summary:
            'A generic “calculated at checkout” note exists; state the actual shipping cost or threshold.',
          impact: 2,
        });
      }
    }

    const first = pages[0];
    if (!first) return result.notDetectable('The cart could not be captured.');
    const checkout = first.elements.find(
      (e) => e.visible && e.interactive && (CHECKOUT_RE.test(e.text) || e.name === 'checkout'),
    );
    const ev = checkout
      ? [
          first.evidenceFor(
            checkout,
            'No note about shipping costs or taxes appears near the subtotal and Checkout button.',
          ),
        ]
      : [first.evidenceMissing('No note about shipping costs or taxes appears in the cart.')];
    return result.fail(ev, { summary: 'No shipping/tax expectation in the cart.' });
  },
});
