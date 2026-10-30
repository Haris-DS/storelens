import { defineCheck, result } from '../../define-check.js';
import { UPSELL_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'pdp.cross_sell',
  category: 'aov_levers',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov', 'quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'Product page recommends complementary products',
  whyItMatters:
    'A “Pairs well with” or “Complete the look” module is the simplest way to raise average order value — shoppers buy the second item they would not have searched for.',
  fixGuide: {
    what: 'Add a complementary-products section (“Pairs well with” / “Frequently bought together”) on product pages, ideally near the add-to-cart button and again below the description.',
    why: 'Cross-sells raise items per order. Complementary picks (socks with shoes) outperform generic “related products”, and placing one module near the button catches the shopper while they are deciding.',
    steps: [
      'Install Shopify’s free “Search & Discovery” app and open Product recommendations → Complementary products. For your top 20 products, pick 2–4 complementary items each.',
      'Open Online Store → Themes → Customize → Products → Default product → Product information → Add block → “Complementary products” ({{themeName}} supports this block) and place it under Buy buttons.',
      'Add the “Related products” section at the bottom of the product template (Add section → Related products) for broader recommendations.',
      'Give the block a benefit title: “Complete the set” or “Pairs well with” — not “You may also like”.',
      'Show price and a one-tap add button in the block if the theme offers it.',
      'Check mobile: the block should show 2 items side by side, not a long vertical list.',
    ],
    freeOption: 'Shopify Search & Discovery (free) + the theme’s Complementary products block.',
    appOption:
      'An upsell / cross-sell app (category: upsell and cross-sell) for “frequently bought together” bundles with a combined add-to-cart and automatic discount.',
    measure:
      'Average order value and items per order (Shopify Analytics), plus the attributed revenue reported by the recommendations app.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const bySelector = page
      .select(
        '.complementary-products, complementary-products, product-recommendations, .product-recommendations, .related-products, [data-section-type*="recommend"], [id^="shopify-section-template"][id*="related"], .rebuy-widget, .frequently-bought-together, .cross-sell, .upsell, .also-bought, .fbt',
      )
      .find(
        (e) =>
          (e.visible || e.box.h > 0) &&
          page.descendantsOf(e).some((d) => d.tag === 'a' && /\/products\//.test(d.href ?? '')),
      );
    const byHeading = page.elements.find(
      (e) => e.visible && /^h[1-6]$/.test(e.tag) && UPSELL_RE.test(e.text) && e.text.length <= 60,
    );
    const hit = bySelector ?? byHeading;

    if (hit) {
      const products = new Set(
        page
          .descendantsOf(hit)
          .filter((d) => d.tag === 'a' && /\/products\//.test(d.href ?? ''))
          .map((d) => d.href?.split('?')[0]),
      );
      const atc = page.elements.find((e) => e.name === 'add' && e.visible);
      const near = atc ? Math.abs(hit.box.y - atc.box.y) <= 900 : false;
      const ev = [
        page.evidenceFor(
          hit,
          `Cross-sell section found (“${hit.text.slice(0, 60)}”)${products.size ? ` with ${products.size} products` : ''}.`,
        ),
      ];
      if (products.size === 0 && !bySelector) {
        return result.warning(ev, {
          summary:
            'A cross-sell heading exists but no products were rendered (possibly loaded late).',
          confidence: 0.6,
        });
      }
      return result.pass(ev, {
        summary: `Cross-sell section${near ? ' near the buy button' : ''} with ${products.size || 'several'} products.`,
      });
    }

    const apps = ctx.appsIn('upsell_cross_sell');
    if (apps.length > 0) {
      return result.warning(
        [
          page.evidenceMissing(
            `An upsell app (${apps.map((a) => a.name).join(', ')}) is installed but no recommendations were visible on the product page.`,
          ),
        ],
        {
          summary: 'Upsell app installed; no cross-sell module rendered.',
          confidence: 0.7,
        },
      );
    }
    return result.fail(
      [
        page.evidenceMissing(
          'No complementary / related products section was found on the product page.',
        ),
      ],
      {
        summary: 'No cross-sell on the product page.',
      },
    );
  },
});
