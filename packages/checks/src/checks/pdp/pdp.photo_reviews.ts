import { defineCheck, result } from '../../define-check';

/** Containers that hold customer photos or videos (review apps and UGC galleries). */
const UGC_CONTAINERS = [
  '[class*="review"]',
  '[class*="Review"]',
  '[class*="ugc"]',
  '[class*="loox"]',
  '[class*="okeReviews-review-media"]',
  '[class*="jdgm-rev__pics"]',
  '[class*="jdgm-media"]',
  '[class*="yotpo-media"]',
  '[class*="stamped-review-image"]',
  '[class*="junip-media"]',
  '[class*="foursixty"]',
  '[class*="covet-pics"]',
  '[class*="instafeed"]',
  '[class*="tagembed"]',
];
/** Containers are often not snapshotted themselves (no text), so match the media inside them. */
const UGC_SELECTOR = UGC_CONTAINERS.flatMap((c) => [`${c} img`, `${c} video`]).join(', ');

const PHOTO_REVIEW_APP_RE = /loox|junip/i;

export default defineCheck({
  id: 'pdp.photo_reviews',
  category: 'trust',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Customer photos or videos appear on the product page',
  whyItMatters:
    'Photos from real customers show fit, size and quality in a way studio images cannot, and they make reviews far more believable.',
  fixGuide: {
    what: 'Collect photo and video reviews and show them on product pages, close to the main gallery or the review summary.',
    why: 'User-generated photos answer “what does it look like in real life?” — one of the main reasons shoppers hesitate on mobile.',
    steps: [
      'In your reviews app, switch on photo and video reviews and the post-purchase review request email.',
      'Offer a small incentive for photo reviews (e.g. a discount on the next order), as allowed by your reviews app and local rules.',
      'Add the app’s media gallery or carousel block to the product template (Online Store → Themes → Customize → Products → Default product → Add block) ({{themeName}}).',
      'Import existing customer photos from social media with the creator’s permission.',
      'Check on a phone that the photos load quickly and open in a lightbox.',
    ],
    freeOption:
      'Most review apps include photo reviews on their free plans; ask happy customers directly for photos.',
    appOption: 'A reviews app (category: reviews) with photo/video reviews and a media gallery.',
    measure:
      'Number of photo reviews collected per month; product page add-to-cart rate before and after adding the gallery.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    // Ignore tiny images (star icons, avatars) so a ratings widget alone does not count as UGC.
    const media = page
      .select(UGC_SELECTOR)
      .find((e) => e.visible && e.box.w >= 60 && e.box.h >= 60);
    if (media) {
      return result.pass(
        [
          page.evidenceFor(
            media,
            'Customer photos or a UGC gallery are visible on the product page.',
          ),
        ],
        { summary: 'Customer photos shown on the product page.', confidence: 0.8 },
      );
    }

    const reviewApps = ctx.appsIn('reviews');
    const photoApp = reviewApps.find((a) => PHOTO_REVIEW_APP_RE.test(a.name));
    if (photoApp) {
      // Photo-first apps load their galleries lazily; absence in the snapshot is a weak signal.
      return result.warning(
        [
          page.evidenceMissing(
            `${photoApp.name} (a photo-review app) is installed, but no customer photos were visible when the page was captured.`,
          ),
        ],
        { summary: 'Photo-review app installed; no photos visible.', confidence: 0.5 },
      );
    }
    return result.fail(
      [
        page.evidenceMissing(
          reviewApps.length > 0
            ? `Reviews are collected (${reviewApps.map((a) => a.name).join(', ')}), but no customer photos or videos were visible on the product page.`
            : 'No customer photos, videos or UGC gallery were found on the product page.',
        ),
      ],
      { summary: 'No customer photos on the product page.', confidence: 0.65 },
    );
  },
});
