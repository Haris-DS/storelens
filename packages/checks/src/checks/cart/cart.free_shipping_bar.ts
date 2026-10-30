import { defineCheck, result } from '../../define-check.js';
import { FREE_SHIPPING_RE, FREE_SHIPPING_THRESHOLD_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'cart.free_shipping_bar',
  category: 'aov_levers',
  pageType: 'cart',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov', 'quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'Cart shows progress toward the free-shipping threshold',
  whyItMatters:
    '“You’re $12 away from free shipping” is the single most effective nudge to add one more item; it pays for itself in average order value.',
  fixGuide: {
    what: 'Show a progress bar in the cart (and cart drawer) that tells the shopper how much more to add to unlock free shipping — and celebrates when they reach it.',
    why: 'Shoppers dislike paying for shipping more than they dislike paying for products. A visible, specific gap (“Add $12 more”) converts that aversion into a larger basket.',
    steps: [
      'Set a free-shipping rate: Settings → Shipping and delivery → your shipping profile → Add rate → “Free shipping” with a minimum order price. A threshold 15–30% above your current average order value is a good start ({{freeShippingThreshold|e.g. $75}}).',
      'Open Online Store → Themes → Customize → Theme settings → Cart (in {{themeName}}). If there is a “Free shipping bar” / “Shipping progress” option, enable it and enter the same threshold.',
      'If the theme lacks it, install a free-shipping bar app and enable its cart drawer and cart page blocks under Customize → Theme settings → App embeds.',
      'Use the message pattern “You’re {amount} away from free shipping” and “🎉 You’ve unlocked free shipping!”.',
      'Mention the threshold in the announcement bar too, so the cart message is not a surprise.',
      'Make sure the bar uses the shopper’s currency if you sell in multiple markets.',
    ],
    freeOption:
      'Theme cart settings (many themes include a shipping progress bar) and a static announcement-bar message.',
    appOption:
      'A free shipping bar / cart upsell app (category: cart progress bar) with multi-tier goals (free shipping → free gift).',
    measure:
      'Average order value and the share of orders above the threshold (Shopify Analytics → Orders, filter by total), 2–4 weeks before vs after.',
  },
  evaluate(ctx) {
    const pages = [
      ctx.page('cart_drawer', 'mobile'),
      ctx.page('cart', 'mobile'),
      ctx.page('cart_drawer', 'desktop'),
      ctx.page('cart', 'desktop'),
    ].filter((p) => p !== undefined);
    if (pages.length === 0) return result.notDetectable('The cart could not be captured.');

    for (const page of pages) {
      // Only in-cart messaging counts; the sitewide announcement bar is a different check.
      const bar = page
        .byClassOrId(
          /free-?shipping|shipping-?(bar|progress|goal|threshold|meter)|cart-?progress|progress-?bar|threshold/i,
        )
        .find(
          (e) =>
            e.visible &&
            !page.inChrome(e) &&
            (FREE_SHIPPING_RE.test(e.text) ||
              FREE_SHIPPING_THRESHOLD_RE.test(e.text) ||
              /progress/i.test(e.classes.join(' '))),
        );
      const text = page.elements.find(
        (e) =>
          e.visible &&
          !page.inChrome(e) &&
          e.text.length <= 200 &&
          (FREE_SHIPPING_THRESHOLD_RE.test(e.text) ||
            /\b(away from|more (for|to get|to unlock|until)|unlocked|qualif(y|ied) for) free (shipping|delivery)\b/i.test(
              e.text,
            )),
      );
      const hit = bar ?? text;
      if (hit) {
        const m = FREE_SHIPPING_THRESHOLD_RE.exec(hit.text);
        return result.pass(
          [
            page.evidenceFor(
              hit,
              `Free-shipping progress message in the ${page.pageType === 'cart_drawer' ? 'cart drawer' : 'cart'}: “${hit.text.slice(0, 120)}”.`,
            ),
          ],
          {
            summary: `Free-shipping bar: “${hit.text.slice(0, 60)}”.`,
            vars: m ? { freeShippingThreshold: m[0] } : undefined,
          },
        );
      }
    }

    const apps = ctx.appsIn('free_shipping_bar');
    const first = pages[0];
    if (!first) return result.notDetectable('The cart could not be captured.');
    if (apps.length > 0) {
      return result.warning(
        [
          first.evidenceMissing(
            `A free-shipping bar app (${apps.map((a) => a.name).join(', ')}) is installed but no progress message was visible in the cart.`,
          ),
        ],
        {
          summary: 'Free-shipping bar app installed but not visible in the cart.',
          confidence: 0.7,
        },
      );
    }
    // A sitewide "free shipping on all orders" means a progress bar is irrelevant.
    const home = ctx.anyPage('home');
    const allFree = home?.elements.find(
      (e) =>
        e.visible &&
        /free (shipping|delivery) on (all|every) orders?|free (shipping|delivery) (worldwide|sitewide|always)/i.test(
          e.text,
        ),
    );
    if (allFree && home) {
      return result.pass(
        [
          home.evidenceFor(
            allFree,
            `The store offers free shipping on all orders (“${allFree.text}”), so a threshold bar is not needed.`,
          ),
        ],
        {
          summary: 'Free shipping on all orders; no threshold bar needed.',
          confidence: 0.8,
        },
      );
    }
    return result.fail(
      [
        first.evidenceMissing(
          'No free-shipping progress bar or “away from free shipping” message was found in the cart.',
        ),
      ],
      {
        summary: 'No free-shipping progress bar in the cart.',
      },
    );
  },
});
