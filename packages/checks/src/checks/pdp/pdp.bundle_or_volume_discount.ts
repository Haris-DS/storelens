import { defineCheck, result } from '../../define-check.js';
import { BUNDLE_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'pdp.bundle_or_volume_discount',
  category: 'aov_levers',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov'],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 1,
  title: 'Bundle or quantity-break offer on the product page',
  whyItMatters:
    '“Buy 2, save 10%” and bundles turn a one-item order into a two-item order — the most direct lever on average order value for consumables and accessories.',
  fixGuide: {
    what: 'Offer a bundle or a volume discount on product pages (e.g. 1 pack / 2 packs −10% / 3 packs −15%) with the savings shown inline.',
    why: 'Shoppers anchored on one unit will add a second when the saving is visible at the moment of choice. Quantity breaks work for consumables; bundles work for complementary items.',
    steps: [
      'Pick products that are bought repeatedly or in sets (Analytics → Sales by product; look at reorders and multi-quantity line items).',
      'Create the discount: Discounts → Create discount → “Amount off products” → “Buy X get Y” or “Volume discount” (Shopify Functions-based volume discounts are available via free apps such as Shopify Bundles for fixed bundles).',
      'Install Shopify Bundles (free) for fixed bundles, or a volume-discount app for quantity breaks, and enable its app block: Online Store → Themes → Customize → Products → Default product → Add block → the app’s “Quantity breaks” block ({{themeName}}).',
      'Place the block directly above the Buy buttons so the choice is made before tapping Add to cart.',
      'Show the per-unit price and “Most popular” tag on the middle tier.',
      'Keep discounts honest: compare-at prices must reflect real regular prices.',
    ],
    freeOption:
      'Shopify Bundles app (free) for fixed bundles and native “Buy X get Y” discounts shown via a text block.',
    appOption:
      'A bundles / volume discount app (category: bundles and quantity breaks) for a tiered selector on the product page.',
    measure:
      'Average order value, items per order and the share of orders with quantity > 1 (Shopify Analytics and the Discounts report).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const bySelector = page
      .select(
        '.bundle, .bundles, .quantity-breaks, .volume-discount, .qty-breaks, [class*="bundle"], [class*="volume-discount"], [class*="quantity-break"], [data-bundle], .pickystory, .fastbundle, .kaching-bundles, .pumper',
      )
      .find((e) => e.visible && e.text.length > 0 && BUNDLE_RE.test(e.text));
    const byText = page.elements.find(
      (e) => e.visible && e.text.length >= 6 && e.text.length <= 160 && BUNDLE_RE.test(e.text),
    );
    const hit = bySelector ?? byText;

    if (hit) {
      return result.pass(
        [page.evidenceFor(hit, `Bundle / volume offer found: “${hit.text.slice(0, 100)}”.`)],
        { summary: `Offer: “${hit.text.slice(0, 60)}”.` },
      );
    }
    const apps = ctx.appsIn('bundles_volume_discounts');
    if (apps.length > 0) {
      return result.warning(
        [
          page.evidenceMissing(
            `A bundles app (${apps.map((a) => a.name).join(', ')}) is installed but no bundle or quantity-break offer was visible on this product page.`,
          ),
        ],
        {
          summary: 'Bundles app installed; no offer visible on this product.',
          confidence: 0.7,
        },
      );
    }
    return result.fail(
      [page.evidenceMissing('No bundle or quantity discount offer was found on the product page.')],
      {
        summary: 'No bundle or volume discount.',
        confidence: 0.9,
      },
    );
  },
});
