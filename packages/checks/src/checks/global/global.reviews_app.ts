import { defineCheck, result } from '../../define-check';
import { findRatingWidgets, showsStarRating } from '../../lib/shopify';

const REVIEW_SCRIPT_RE =
  /judge\.?me|loox\.io|yotpo|stamped\.io|okendo|reviews\.io|trustpilot|fera\.ai|juniphq|alireviews|shopify_product_reviews|spr\.js|rivyo|opinew|lai-?reviews|ryviu/i;

export default defineCheck({
  id: 'global.reviews_app',
  category: 'trust',
  pageType: 'product',
  devices: ['mobile', 'desktop'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 2,
  title: 'Customer reviews are collected and displayed',
  whyItMatters:
    'Products with visible reviews convert far better than products without; reviews are the strongest trust signal a small store can add.',
  fixGuide: {
    what: 'Install a reviews system, display star ratings and reviews on product pages, and automatically ask customers for reviews after delivery.',
    why: 'Shoppers trust other customers more than your copy. Reviews answer objections (fit, quality, delivery) in the customer’s own words.',
    steps: [
      'In the Shopify App Store choose a reviews app (several have free plans). Install it and connect it to your store.',
      'In the app, enable automatic review request emails, sent 7–14 days after fulfillment, with a one-click star rating in the email.',
      'Open Online Store → Themes → Customize → Products → Default product. Click “Add block” and add the app’s “Star rating” block directly under the product title, and the “Reviews” block below the description.',
      'If you have past orders, use the app’s import or “request reviews for past orders” feature to seed your first reviews.',
      'Turn on the app’s rich snippets / JSON-LD option so stars can show in Google results.',
      'Add the app’s “all reviews” or “testimonials” block to the homepage via Customize → Add section.',
    ],
    freeOption:
      'Collect reviews by replying to order confirmation emails and add them manually as a “Rich text” or “Collapsible content” block on product pages (no stars, but still social proof).',
    appOption:
      'A product reviews app (category: reviews) — pick one with automatic request emails, photo reviews and a free tier that fits your order volume.',
    measure:
      'Number of reviews collected per month and product-page conversion rate for products with ≥ 5 reviews vs. none (Shopify Analytics → Conversion by product).',
  },
  evaluate(ctx) {
    const productPages = ctx.pagesOf('product');
    const homePages = ctx.pagesOf('home');
    const pages = [...productPages, ...homePages];
    if (pages.length === 0) return result.notDetectable('No pages were captured.');

    const apps = ctx.appsIn('reviews');
    const scriptPage = pages.find((p) => p.hasScript(REVIEW_SCRIPT_RE));

    // Review markup in JSON-LD (AggregateRating) on the product page.
    const jsonLdPage = productPages.find((p) =>
      p.dom.jsonLd.some((block) => JSON.stringify(block).includes('AggregateRating')),
    );

    const widgetPage = productPages.find((p) => findRatingWidgets(p).length > 0);

    const evidence = [];
    if (widgetPage) {
      const widgets = findRatingWidgets(widgetPage);
      const rating = widgets.find((e) => showsStarRating(widgetPage, e));
      const w = rating ?? widgets[0];
      if (w)
        evidence.push(
          widgetPage.evidenceFor(
            w,
            rating
              ? 'A star rating / review widget is displayed on the product page.'
              : 'A customer review is displayed on the product page.',
          ),
        );
    }
    if (jsonLdPage) {
      evidence.push(
        jsonLdPage.evidenceText(
          'AggregateRating',
          'Product page includes AggregateRating review markup (JSON-LD).',
        ),
      );
    }
    if (scriptPage) {
      const names = apps.length ? apps.map((a) => a.name).join(', ') : 'a reviews app';
      evidence.push(scriptPage.evidenceText(names, `A reviews app script is loaded (${names}).`));
    }

    if (widgetPage || jsonLdPage) {
      return result.pass(evidence, {
        summary: apps.length
          ? `Reviews are displayed. Reviews app found: ${apps.map((a) => a.name).join(', ')}.`
          : 'Reviews are displayed.',
      });
    }
    if (scriptPage) {
      // App installed but no widget rendered on the PDP we looked at.
      return result.warning(evidence, {
        summary: 'A reviews app is installed but no rating widget was visible on the product page.',
        confidence: 0.7,
      });
    }

    const target = productPages[0] ?? homePages[0];
    if (!target) return result.notDetectable('No product or home page capture available.');
    return result.fail([
      target.evidenceMissing(
        'No reviews app, star rating widget or review markup was found on the product page.',
      ),
    ]);
  },
});
