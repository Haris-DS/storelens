import { defineCheck, result } from '../../define-check';
import { findRatingWidgets, productTitle, showsStarRating } from '../../lib/shopify';
import { verticalGap } from '../../lib/geometry';

const NEAR_PX = 220;

export default defineCheck({
  id: 'pdp.reviews_near_title',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 2,
  title: 'Star rating is shown next to the product title',
  whyItMatters:
    'A star rating beside the title is the first trust signal a shopper sees on the product page; reviews buried at the bottom are rarely found.',
  fixGuide: {
    what: 'Show the aggregate star rating and review count directly under the product title, linking to the full reviews section further down.',
    why: 'Shoppers scan title → rating → price in under two seconds. A visible “★★★★★ 4.8 (212)” at that moment reduces hesitation; the same reviews 3 screens lower do not.',
    steps: [
      'Open Online Store → Themes → Customize → Products → Default product.',
      'In the Product information section, click “Add block” and choose your reviews app’s “Star rating” / “Rating badge” block (installed apps appear under “Apps”). If you use Shopify’s product rating metafield, choose the theme’s built-in “Rating” block instead.',
      'Drag the rating block so it sits directly below the Title block and above Price.',
      'In the reviews app settings, enable “link badge to reviews section” so tapping the stars scrolls to the full reviews.',
      'Hide the badge on products with 0 reviews (most apps have this option) to avoid showing empty stars.',
      'Check on mobile that stars and count are on one line and at least 14px tall.',
    ],
    freeOption:
      'The theme’s built-in Rating block with Shopify’s product rating metafields (filled by most reviews apps).',
    appOption: 'A reviews app (category: reviews) provides the star rating block automatically.',
    measure:
      'Product page → add-to-cart rate for products with ≥ 5 reviews, before vs after moving the rating.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const title = productTitle(page);
    if (!title) return result.notDetectable('The product title could not be located on the page.');

    // A customer quote near the title is not a rating, nor is the name under it.
    const widgets = findRatingWidgets(page).filter(
      (w) => w.visible && w.box.h > 0 && showsStarRating(page, w),
    );
    if (widgets.length === 0) {
      const hasReviewsApp = ctx.appsIn('reviews').length > 0;
      return result.fail(
        [
          page.evidenceFor(
            title,
            `No star rating is displayed near the product title${hasReviewsApp ? ' even though a reviews app is installed' : ''}.`,
          ),
        ],
        { summary: 'No star rating near the title.', confidence: hasReviewsApp ? 1 : 0.85 },
      );
    }

    const nearest = widgets
      .map((w) => ({ w, gap: verticalGap(title.box, w.box) }))
      .sort((a, b) => a.gap - b.gap)[0];
    if (!nearest) return result.notDetectable('Rating widgets could not be measured.');

    if (nearest.gap <= NEAR_PX && nearest.w.box.y >= title.box.y - 120) {
      return result.pass(
        [
          page.evidenceFor(
            nearest.w,
            `Star rating (“${nearest.w.text.slice(0, 60) || nearest.w.ariaLabel || 'rating widget'}”) is ${Math.round(nearest.gap)}px from the product title.`,
          ),
        ],
        {
          summary: 'Star rating shown next to the title.',
        },
      );
    }
    return result.warning(
      [
        page.evidenceFor(title, 'Product title.'),
        page.evidenceFor(
          nearest.w,
          `A rating widget exists but is ${Math.round(nearest.gap)}px away from the title (further down the page).`,
        ),
      ],
      { summary: `Rating widget is ${Math.round(nearest.gap)}px below the title.` },
    );
  },
});
