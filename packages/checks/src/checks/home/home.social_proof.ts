import { defineCheck, result } from '../../define-check.js';
import { findRatingWidgets } from '../../lib/shopify.js';
import { REVIEWS_RE } from '../../lib/text.js';

const PRESS_RE =
  /(?:^|[^\w])(as seen (in|on)|featured (in|on)|in the press|press|trusted by|loved by|join \d|[\d,.]+\+? (happy )?(customers|reviews|orders|shoppers)|rated [\d.]+|[\d.]+\/5|★|⭐)(?=[^\w]|$)/i;
const UGC_RE =
  /\b(instagram|#\w+|tag us|@\w{3,}|customer photos|community|our customers|real customers|testimonials?|what (our )?customers say)\b/i;

export default defineCheck({
  id: 'home.social_proof',
  category: 'trust',
  pageType: 'home',
  devices: ['mobile', 'desktop'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Homepage shows social proof (reviews, ratings, press or customer photos)',
  whyItMatters:
    'New visitors look for signs that other people buy from you; a rating summary or press logos on the homepage answers that before they have to ask.',
  fixGuide: {
    what: 'Add at least one social-proof element to the homepage: an aggregate star rating with review count, a reviews carousel, press logos, or real customer photos.',
    why: 'Social proof reduces perceived risk for first-time buyers, which is the main reason homepage visitors leave without clicking a product.',
    steps: [
      'If you use a reviews app, open Online Store → Themes → Customize → homepage → Add section and add the app’s “Reviews carousel” or “Testimonials” block right under the hero.',
      'Without an app: Add section → “Multicolumn” (or “Rich text”) in {{themeName}} and paste 3 short customer quotes with first name and city, each with a star row (★★★★★).',
      'If you have been featured anywhere, add a “Logo list” section titled “As seen in” with 3–6 logos.',
      'Add an aggregate line near the hero, e.g. “Rated 4.8/5 by 2,300+ customers” — only if the number is real and current.',
      'On mobile, check the section appears within the first two screens; move it up if it is buried below collections.',
    ],
    freeOption:
      'Multicolumn / Rich text sections with real quotes, or the free blocks shipped with most reviews apps.',
    appOption:
      'A reviews app (category: reviews) with a homepage carousel block, or a UGC app (category: social proof) that pulls tagged customer photos from Instagram.',
    measure:
      'Homepage → product page click-through rate and overall conversion rate in Shopify Analytics, 2 weeks before vs after.',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile') ?? ctx.page('home', 'desktop');
    if (!page) return result.notDetectable('The homepage could not be captured.');

    const evidence = [];

    const widgets = findRatingWidgets(page);
    const widget = widgets[0];
    if (widget)
      evidence.push(
        page.evidenceFor(
          widget,
          `A star rating / review element is shown on the homepage (“${widget.text.slice(0, 80)}”).`,
        ),
      );

    const pressOrStats = page.elements.find(
      (e) =>
        e.visible &&
        e.text.length <= 120 &&
        PRESS_RE.test(e.text) &&
        !widgets.some((w) => w.idx === e.idx),
    );
    if (pressOrStats)
      evidence.push(
        page.evidenceFor(pressOrStats, `Social proof statement found: “${pressOrStats.text}”.`),
      );

    const logoSection = page
      .byClassOrId(/logo-?(list|bar|cloud)|press|as-seen|featured-in/i)
      .find((e) => e.visible && e.box.h > 20);
    if (logoSection && !pressOrStats)
      evidence.push(
        page.evidenceFor(logoSection, 'A press / logo section is present on the homepage.'),
      );

    const reviewsSection = page
      .byClassOrId(/testimonial|review|rating|social-proof/i)
      .find((e) => e.visible && e.box.h > 40 && REVIEWS_RE.test(e.text));
    if (reviewsSection && !widget)
      evidence.push(
        page.evidenceFor(
          reviewsSection,
          'A reviews / testimonials section is present on the homepage.',
        ),
      );

    const ugc = page.elements.find(
      (e) => e.visible && e.text.length <= 120 && UGC_RE.test(e.text) && /h[1-6]/.test(e.tag),
    );
    if (ugc)
      evidence.push(
        page.evidenceFor(ugc, `A customer / community section is present (“${ugc.text}”).`),
      );

    if (evidence.length === 0) {
      return result.fail([
        page.evidenceMissing(
          'No reviews, ratings, press mentions or customer photos were found on the homepage.',
        ),
      ]);
    }
    const strong =
      widget !== undefined || pressOrStats !== undefined || reviewsSection !== undefined;
    if (!strong) {
      return result.warning(evidence, {
        summary:
          'Only a weak social-proof signal (logos or community section without ratings) was found.',
        confidence: 0.7,
      });
    }
    return result.pass(evidence, {
      summary: `${evidence.length} social-proof element${evidence.length === 1 ? '' : 's'} found on the homepage.`,
    });
  },
});
