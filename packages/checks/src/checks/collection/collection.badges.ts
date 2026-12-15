import { defineCheck, result } from '../../define-check';
import { SALE_BADGE_RE } from '../../lib/text';

export default defineCheck({
  id: 'collection.badges',
  category: 'navigation_discovery',
  pageType: 'collection',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 2,
  title: 'Product cards use badges (Sale, Best seller, New)',
  whyItMatters:
    'Badges guide the eye in a grid of similar products and give hesitant shoppers a reason to pick one — “Best seller” is the safest choice.',
  fixGuide: {
    what: 'Show badges on product cards for sale items, best sellers and new arrivals.',
    why: 'In a grid, every card competes for attention. A “Best seller” badge lifts clicks on that product (and it converts better because it already sells), and “Sale” badges are the strongest trigger for price-sensitive shoppers.',
    steps: [
      'Open Online Store → Themes → Customize → Theme settings → Badges (in {{themeName}}; some themes place this under Product cards). Enable Sale and Sold out badges and pick a corner position and color.',
      'Set compare-at prices on discounted products so the Sale badge appears automatically.',
      'For “Best seller” / “New” badges: tag the products (Products → select → Add tags → bestseller / new). If the theme supports custom badges from tags or metafields, enable it; otherwise use a badge app.',
      'Limit badges to one per card and to a minority of products — if everything has a badge, nothing stands out.',
      'Check mobile: badges must not cover the product itself in the image.',
    ],
    freeOption: 'Theme badge settings and product tags.',
    appOption:
      'A product labels / badges app (category: merchandising) for custom badges by tag, inventory or date.',
    measure:
      'Click-through rate of badged vs. non-badged products on the same collection page (heatmap tool) and sales of the badged products.',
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

    const badge =
      page
        .byClassOrId(/badge|label--sale|product-label|card__badge|tag--sale|sticker|ribbon/i)
        .find((e) => e.visible && e.text.length > 0 && e.text.length <= 24) ??
      page.elements.find(
        (e) =>
          e.visible &&
          e.text.length <= 24 &&
          SALE_BADGE_RE.test(e.text) &&
          (e.position === 'absolute' || e.classes.some((c) => /badge|label|tag/i.test(c))),
      );

    if (badge) {
      return result.pass(
        [page.evidenceFor(badge, `Product cards show badges (e.g. “${badge.text}”).`)],
        { summary: `Badges in use (“${badge.text}”).` },
      );
    }
    if (productCount === 1) {
      return result.notDetectable(
        'The collection we captured lists only 1 product. Badges help shoppers choose between products, so they could not be assessed.',
      );
    }
    return result.fail(
      [
        page.evidenceMissing(
          `None of the ${productCount} product cards shows a Sale, Best seller or New badge.`,
        ),
      ],
      {
        summary: 'No badges on product cards.',
        confidence: 0.8,
      },
    );
  },
});
