import { defineCheck, result } from '../../define-check.js';
import { GIFT_RE } from '../../lib/text.js';

const GIFTABLE_HINT_RE =
  /\b(gift|jewel|candle|perfume|fragrance|chocolate|flower|baby|wedding|anniversary|birthday|christmas|valentine|mother|father|skincare|beauty|watch|accessor|tea|coffee|book|toy|hamper|box)\b/i;

export default defineCheck({
  id: 'aov.gift_options',
  category: 'aov_levers',
  pageType: 'cart',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 1,
  title: 'Gift wrap or gift note option is offered',
  whyItMatters:
    'For giftable products, a paid gift-wrap option and a free gift note raise order value and make the store the easy choice for gift buyers.',
  fixGuide: {
    what: 'Offer a gift note (free) and a paid gift-wrap or gift-box option on the product page or in the cart.',
    why: 'Gift buyers pay for convenience. A $5–10 wrap option added by 10–20% of gift orders is a direct AOV lift, and a gift note removes a reason to buy elsewhere.',
    steps: [
      'Create a “Gift wrapping” product (Products → Add product) with a price and a clear image; hide it from collections by setting its availability to Online Store only and excluding it from automated collections.',
      'Open Online Store → Themes → Customize → Theme settings → Cart ({{themeName}}). Enable “Cart note” and rename the label to “Add a gift message”.',
      'If the theme offers a gift wrapping setting (some do), select the gift-wrap product there; otherwise add a “Gift wrap this order (+$5)” checkbox via a product add-on / gift options app.',
      'On product pages for giftable items, add a short line “Gift wrapping available at checkout” under the buy button (Icon with text block).',
      'During peak gifting periods, mention gift options in the announcement bar.',
    ],
    freeOption:
      'Shopify cart note (free gift message) plus a gift-wrap product added by the customer.',
    appOption:
      'A gift options / product add-ons app (category: gift options) for a checkbox-style wrap upsell with per-item notes.',
    measure:
      'Attach rate of the gift-wrap product and AOV of orders with a gift note (Analytics → Sales by product; Orders filtered by note).',
  },
  evaluate(ctx) {
    const pages = [
      ctx.page('cart_drawer', 'mobile'),
      ctx.page('cart', 'mobile'),
      ctx.page('product', 'mobile'),
      ctx.page('cart', 'desktop'),
      ctx.page('product', 'desktop'),
    ].filter((p) => p !== undefined);
    if (pages.length === 0)
      return result.notDetectable('Neither the cart nor the product page could be captured.');

    for (const page of pages) {
      const el =
        page.elements.find((e) => e.visible && e.text.length <= 160 && GIFT_RE.test(e.text)) ??
        page.elements.find(
          (e) =>
            (e.placeholder !== undefined && GIFT_RE.test(e.placeholder)) ||
            (e.ariaLabel !== undefined && GIFT_RE.test(e.ariaLabel)) ||
            (e.name !== undefined && /gift|note/i.test(e.name) && e.tag === 'textarea'),
        );
      if (el) {
        return result.pass(
          [
            page.evidenceFor(
              el,
              `Gift option found on the ${page.pageType} page: “${el.text || el.placeholder || el.ariaLabel || 'gift field'}”.`,
            ),
          ],
          {
            summary: 'Gift wrap / note option available.',
          },
        );
      }
    }

    // Relevance: only a real finding when the catalog looks giftable.
    const product = ctx.product;
    const home = ctx.anyPage('home');
    const giftable = GIFTABLE_HINT_RE.test(
      `${product?.title ?? ''} ${product?.productType ?? ''} ${product?.tags.join(' ') ?? ''} ${home?.dom.title ?? ''} ${home?.dom.meta['description'] ?? ''}`,
    );
    const apps = ctx.appsIn('gift_options');
    const first = pages[0];
    if (!first) return result.notDetectable('No pages were captured.');

    if (apps.length > 0) {
      return result.warning(
        [
          first.evidenceMissing(
            `A gift options app (${apps.map((a) => a.name).join(', ')}) is installed but no gift wrap/note option was visible.`,
          ),
        ],
        {
          summary: 'Gift app installed but no option visible.',
          confidence: 0.7,
        },
      );
    }
    if (giftable) {
      return result.fail(
        [
          first.evidenceMissing(
            'No gift wrap, gift box or gift note option was found in the cart or on the product page, although the products look giftable.',
          ),
        ],
        {
          summary: 'No gift options for a giftable catalog.',
          confidence: 0.8,
        },
      );
    }
    return result.warning(
      [
        first.evidenceMissing(
          'No gift wrap or gift note option was found. This matters mainly if your products are bought as gifts.',
        ),
      ],
      {
        summary: 'No gift options (relevance depends on your catalog).',
        confidence: 0.6,
        impact: 1,
      },
    );
  },
});
