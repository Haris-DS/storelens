import { defineCheck, result } from '../../define-check.js';
import { looksLikePrice } from '../../lib/prices.js';

export default defineCheck({
  id: 'home.bestsellers',
  category: 'navigation_discovery',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Homepage shows a product grid with prices',
  whyItMatters:
    'Many visitors want to see products and prices immediately; a featured-collection grid on the homepage shortens the path to the product page.',
  fixGuide: {
    what: 'Add a “Featured collection” section with your best sellers (4–8 products, with prices) high on the homepage.',
    why: 'A product grid lets undecided visitors self-select by picture and price without navigating menus, which raises homepage → product click-through.',
    steps: [
      'In Shopify admin go to Products → Collections → Create collection named “Best sellers”. Use an automated condition (e.g. tag = bestseller) or pick products manually from Analytics → Sales by product.',
      'Open Online Store → Themes → Customize → homepage → Add section → “Featured collection” and choose the Best sellers collection.',
      'Set “Maximum products to show” to 4–8 and enable “Show price” / “Show vendor” as appropriate in the section settings of {{themeName}}.',
      'Drag the section so it sits directly under the hero (or under the social-proof section).',
      'Turn on “Show ‘View all’ button” so shoppers can continue to the full collection.',
      'On mobile preview, make sure two products per row are shown and prices are legible.',
    ],
    freeOption: 'The built-in Featured collection section in every Shopify theme.',
    appOption:
      'A product recommendations app (category: upsell / recommendations) can replace the static grid with “Trending now” based on recent sales.',
    measure:
      'Homepage product click-through rate and the share of sessions that view a product page (Shopify Analytics → Online store conversion funnel).',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile') ?? ctx.page('home', 'desktop');
    if (!page) return result.notDetectable('The homepage could not be captured.');

    const productLinks = page.linksMatching(/\/products\/[^/?#]+/, { visibleOnly: true });
    const distinctProducts = new Set(productLinks.map((l) => l.href?.split('?')[0] ?? ''));

    const priceEls = page.elements.filter(
      (e) => e.visible && e.text.length <= 40 && looksLikePrice(e.text),
    );

    // Prices near product links (same card): any price element within 320px vertically of a product link.
    const pricedProducts = new Set<string>();
    for (const link of productLinks) {
      const href = link.href?.split('?')[0] ?? '';
      if (
        priceEls.some(
          (p) => Math.abs(p.box.y - link.box.y) <= 320 && Math.abs(p.box.x - link.box.x) <= 400,
        )
      ) {
        pricedProducts.add(href);
      }
    }

    if (distinctProducts.size < 2) {
      return result.fail(
        [
          page.evidenceMissing(
            'The homepage does not show a product grid (fewer than two product links found).',
          ),
        ],
        {
          summary: `${distinctProducts.size} product link${distinctProducts.size === 1 ? '' : 's'} on the homepage.`,
        },
      );
    }

    const firstLink = productLinks[0];
    const firstPrice = priceEls[0];
    const evidence = [];
    if (firstLink)
      evidence.push(
        page.evidenceFor(
          firstLink,
          `${distinctProducts.size} products are linked from the homepage grid.`,
        ),
      );
    if (pricedProducts.size > 0 && firstPrice) {
      evidence.push(
        page.evidenceFor(
          firstPrice,
          `${pricedProducts.size} of them show a price next to the product.`,
        ),
      );
      return result.pass(evidence, {
        summary: `${distinctProducts.size} products shown, ${pricedProducts.size} with prices.`,
      });
    }
    evidence.push(page.evidenceMissing('Products are shown but without visible prices.'));
    return result.warning(evidence, {
      summary: `${distinctProducts.size} products shown without prices.`,
    });
  },
});
