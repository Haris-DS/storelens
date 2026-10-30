import { defineCheck, result } from '../../define-check.js';
import { QUICK_ADD_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'collection.quick_add',
  category: 'navigation_discovery',
  pageType: 'collection',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 1,
  title: 'Collection cards offer quick add or quick view',
  whyItMatters:
    'Letting shoppers add simple products straight from the grid removes a page load from the path to checkout, especially for repeat purchases.',
  fixGuide: {
    what: 'Enable a “Quick add” (or “Quick view”) button on product cards in collections so single-variant products can be added without opening the product page.',
    why: 'Each extra page is a chance to leave. For low-consideration or repeat-buy products, quick add measurably increases items per order.',
    steps: [
      'Open Online Store → Themes → Customize → Collections → Default collection and select the “Product grid” section.',
      'Set “Quick add” to “Standard” (adds single-variant products directly, opens a modal for products with options) — in {{themeName}} this is a Product grid or Theme settings → Product cards option.',
      'If your theme lacks quick add, enable “Quick view” instead, or consider a theme update (Themes → Theme library → Update available).',
      'Enable the same setting for the “Featured collection” section on the homepage.',
      'Check on mobile that the quick-add button is at least 44px tall and does not cover the product image.',
    ],
    freeOption: 'Theme setting in current Shopify themes (Dawn 7+ and most paid themes).',
    appOption:
      'A quick view / quick add app (category: product discovery) if the theme has no built-in option.',
    measure:
      'Items per order and add-to-cart rate from collection pages (Shopify Analytics → Online store conversion).',
  },
  evaluate(ctx) {
    const page = ctx.page('collection', 'mobile') ?? ctx.page('collection', 'desktop');
    if (!page) return result.notDetectable('No collection page was captured.');

    const productCount = new Set(
      page
        .linksMatching(/\/products\/[^/?#]+/, { visibleOnly: true })
        .map((l) => l.href?.split('?')[0]),
    ).size;
    if (productCount === 0)
      return result.notDetectable('No product cards were found on the collection page.');

    const quickAdd =
      page
        .select(
          '.quick-add, quick-add-modal, .quick-add__submit, [data-quick-add], .card__quick-add, .quick-view, [data-quick-view], .quickview, .product-card__quick-add, form[action*="/cart/add"] button',
        )
        .find((e) => e.visible && e.box.h > 10) ??
      page.elements.find(
        (e) =>
          e.visible &&
          e.interactive &&
          (e.tag === 'button' || e.role === 'button') &&
          QUICK_ADD_RE.test(e.text) &&
          e.text.length <= 24,
      ) ??
      page.elements.find(
        (e) =>
          e.visible &&
          e.interactive &&
          e.ariaLabel !== undefined &&
          /quick (add|view|buy)|add to cart/i.test(e.ariaLabel),
      );

    if (quickAdd) {
      return result.pass([
        page.evidenceFor(quickAdd, 'Product cards include a quick add / quick view control.'),
      ]);
    }
    return result.fail(
      [
        page.evidenceMissing(
          `None of the ${productCount} product cards offers quick add or quick view.`,
        ),
      ],
      {
        summary: 'No quick add on collection cards.',
      },
    );
  },
});
