import { defineCheck, result } from '../../define-check';
import { belongsToOtherProduct } from '../../lib/shopify';

const MIN_IMAGES = 4;

export default defineCheck({
  id: 'pdp.image_count',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile', 'desktop'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 4,
  defaultEffort: 3,
  version: 2,
  title: 'Product has at least 4 images, zoom, and ideally a video',
  whyItMatters:
    'Shoppers cannot touch the product; multiple angles, a zoom and a short video are the closest substitute and strongly affect conversion and returns.',
  fixGuide: {
    what: 'Give {{productName}} at least 4 images (front, back, detail, in use/scale), enable zoom, and add a short video or 360 view where possible.',
    why: 'Each additional useful image answers a question (texture, size, fit, what is in the box). Products with video and zoom convert better and are returned less often.',
    steps: [
      'Go to Products → {{productName}} → Media. Upload at least 4 images: a clean front shot, a back/side shot, a close-up of material or detail, and a lifestyle photo that shows scale.',
      'Upload a 15–30 second video (MP4, under 1 GB) showing the product in use, or add a YouTube/Vimeo link via “Add media from URL”.',
      'Drag the strongest image to the first position; it is used in collections and ads.',
      'Open Online Store → Themes → Customize → Products → Default product → Product information section and enable “Image zoom” (lightbox or hover) in {{themeName}}.',
      'Add descriptive alt text to each image (Media → Edit alt text) for accessibility and SEO.',
      'Repeat for your top 20 products by revenue first (Analytics → Sales by product).',
    ],
    freeOption:
      'Phone camera + natural light, or free product mockup tools; Shopify hosts video at no extra cost.',
    appOption:
      'A product media / 3D & video app (category: product media) if you need 360° spins or bulk video hosting.',
    measure:
      'Product page conversion rate and return rate for the updated products (Shopify Analytics → Sales by product; Orders → Returns).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const product = ctx.product;
    const vars = product ? { productName: product.title } : undefined;

    // Prefer Shopify product JSON (exact), otherwise count gallery images in the DOM.
    let imageCount: number;
    let hasVideo: boolean;
    let source: string;
    if (product) {
      imageCount = product.imageCount;
      hasVideo = product.hasVideo;
      source = 'product data';
    } else {
      const gallery = page.byClassOrId(
        /product__media|product-media|product-gallery|product__gallery|product-single__media|product-images|media-gallery|swiper|splide|flickity|slider/i,
      )[0];
      const scope = gallery ? page.descendantsOf(gallery) : page.elements;
      const imgs = scope.filter(
        (e) => e.tag === 'img' && (e.visible || e.box.w > 0) && (e.naturalWidth ?? 0) !== 1,
      );
      const srcs = new Set(
        imgs.map((i) => (i.src ?? '').replace(/(_\d+x\d*|_\d+x|&width=\d+|\?.*$)/g, '')),
      );
      imageCount = Math.max(srcs.size, imgs.length > 0 ? 1 : 0);
      hasVideo = scope.some(
        (e) =>
          e.tag === 'video' ||
          (e.tag === 'iframe' && /youtube|vimeo/i.test(e.src ?? '')) ||
          e.classes.some((c) => /video|external-video|deferred-media/i.test(c)),
      );
      source = 'the page gallery';
    }

    const zoom =
      page.elements.some(
        (e) =>
          e.classes.some((c) =>
            /zoom|lightbox|photoswipe|pswp|magnif|image-magnify|modal-opener|product__modal/i.test(
              c,
            ),
          ) || e.attrs['data-zoom'] !== undefined,
      ) ||
      page.$(
        '[data-zoom], .image-magnify-lightbox, .product__modal-opener, modal-opener, .zoomable, .js-photoswipe__zoom, .product-single__photo--has-thumbnails',
      ).length > 0;

    // Videos elsewhere on the page are worth knowing about, but shoppers look in the gallery.
    const elsewhere = hasVideo
      ? 0
      : page.elements.filter(
          (e) =>
            e.tag === 'video' &&
            e.visible &&
            e.box.w >= 60 &&
            e.box.h >= 60 &&
            !page.inChrome(e) &&
            !belongsToOtherProduct(page, e),
        ).length;
    const videoNote = hasVideo
      ? 'video present'
      : `no video in the product gallery${elsewhere > 0 ? ` (${elsewhere} video${elsewhere === 1 ? ' is' : 's are'} shown elsewhere on the page)` : ''}`;

    const metric = {
      name: 'Product images',
      value: imageCount,
      threshold: MIN_IMAGES,
      comparator: '>=' as const,
    };
    const evidence = [
      page.evidenceMetric(
        metric,
        `${imageCount} image${imageCount === 1 ? '' : 's'} found for this product (from ${source}); ${videoNote}; zoom ${zoom ? 'available' : 'not detected'}.`,
      ),
    ];
    const gallery = page.byClassOrId(
      /product__media|product-media|product-gallery|product__gallery|media-gallery/i,
    )[0];
    if (gallery) evidence.push(page.evidenceFor(gallery, 'Product media gallery.'));

    const summary = `${imageCount} images, ${hasVideo ? 'with video' : 'no gallery video'}, zoom ${zoom ? 'on' : 'off'}.`;
    if (imageCount >= MIN_IMAGES && zoom && hasVideo)
      return result.pass(evidence, { summary, vars });
    if (imageCount >= MIN_IMAGES && (zoom || hasVideo))
      return result.pass(evidence, { summary, vars, confidence: 0.9 });
    if (imageCount >= MIN_IMAGES)
      return result.warning(evidence, {
        summary: `${summary} Add zoom or a video to the gallery.`,
        vars,
        impact: 2,
      });
    if (imageCount >= 2) return result.warning(evidence, { summary, vars });
    return result.fail(evidence, { summary, vars });
  },
});
