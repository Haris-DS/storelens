import { defineCheck, result } from '../../define-check';
import { findRatingWidgets } from '../../lib/shopify';
import { REVIEWS_RE } from '../../lib/text';

export default defineCheck({
  id: 'landing.social_proof',
  category: 'trust',
  pageType: 'landing',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Your page shows reviews or testimonials',
  whyItMatters:
    'Visitors arriving on a content page often do not know the brand yet. Reviews from real customers make the claims on the page believable.',
  fixGuide: {
    what: 'Add a few customer reviews, a star rating summary or testimonials to the page, near the shopping button.',
    why: 'Social proof is one of the strongest trust signals for first-time visitors, especially for wellness and lifestyle products.',
    steps: [
      'Pick 3–5 reviews that match the topic of this page.',
      'Add your reviews app’s carousel or testimonial block to the page template ({{themeName}}).',
      'Or add a “Testimonials” / “Multicolumn” section with quotes, names and star ratings.',
      'Place it near the shopping button.',
    ],
    freeOption: 'A Multicolumn section with customer quotes (with permission) — no app needed.',
    appOption: 'A reviews app (category: reviews) with a carousel block.',
    measure: 'Click-through from this page to products, before and after adding reviews.',
  },
  evaluate(ctx) {
    const page = ctx.page('landing', 'mobile') ?? ctx.page('landing', 'desktop');
    if (!page) return result.notDetectable('Your page could not be captured.');
    const widget = findRatingWidgets(page).find((w) => !page.inChrome(w));
    if (widget) {
      return result.pass(
        [
          page.evidenceFor(
            widget,
            `A rating / review element is shown (“${widget.text.slice(0, 80)}”).`,
          ),
        ],
        { summary: 'Reviews or ratings are shown on the page.' },
      );
    }
    const section = page
      .byClassOrId(/testimonial|review|rating|social-proof|quote/i)
      .find((e) => e.visible && e.box.h > 40 && !page.inChrome(e) && REVIEWS_RE.test(e.text));
    if (section) {
      return result.pass(
        [page.evidenceFor(section, 'A testimonials / reviews section is on the page.')],
        { summary: 'Testimonials are shown on the page.' },
      );
    }
    return result.fail(
      [page.evidenceMissing('No reviews, ratings or testimonials were found in the page content.')],
      { summary: 'No reviews or testimonials on the page.', confidence: 0.75 },
    );
  },
});
