import { defineCheck, result } from '../../define-check.js';

const POST_PURCHASE_SCRIPT_RE =
  /reconvert|aftersell|zipify|carthook|post-?purchase|honeycomb|conversionbear|upsellplus|one-?click-?upsell/i;

export default defineCheck({
  id: 'aov.post_purchase_upsell',
  category: 'aov_levers',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['shopify'],
  tags: ['aov'],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'A post-purchase upsell offer is in place',
  whyItMatters:
    'A one-click offer shown after payment adds revenue with zero risk to the original conversion — the shopper has already paid.',
  fixGuide: {
    what: 'Install a post-purchase upsell app and configure one or two offers shown between payment and the thank-you page, accepted with a single tap (no re-entering payment details).',
    why: 'Post-purchase offers cannot hurt checkout conversion because they appear after the order is placed. Typical acceptance is in the single digits percent, which on a healthy store is pure margin.',
    steps: [
      'In the Shopify App Store, install a post-purchase upsell app (several offer free tiers). It must use Shopify’s official post-purchase checkout extension.',
      'Settings → Checkout → Post-purchase page: select the app as the post-purchase provider.',
      'In the app, create an offer: a complementary product or a “buy another at 20% off” for the item just purchased. Keep it to one product per screen, two screens max.',
      'Write the offer copy as a thank-you plus a time-limited bonus (“Thanks! Add a second pair for 20% off — this offer only appears once”).',
      'Place a test order in a test payment gateway to confirm the offer shows and the one-click add works.',
      'Review acceptance rate monthly and rotate offers that fall below ~3%.',
    ],
    freeOption:
      'Shopify’s native post-purchase page supports apps only; without an app, use the thank-you page “Additional scripts/customizations” to show a discount code for the next order.',
    appOption:
      'A post-purchase upsell app (category: post-purchase upsell) using Shopify’s post-purchase extension.',
    measure:
      'Post-purchase offer acceptance rate and incremental revenue reported by the app; AOV in Shopify Analytics.',
  },
  evaluate(ctx) {
    const apps = ctx.appsIn('post_purchase');
    const scriptPage = ctx.pages.find((p) => p.hasScript(POST_PURCHASE_SCRIPT_RE));
    const page = ctx.anyPage('home') ?? ctx.pages[0];
    if (!page) return result.notDetectable('No pages were captured.');

    if (apps.length > 0 || scriptPage) {
      const names = apps.length > 0 ? apps.map((a) => a.name).join(', ') : 'a post-purchase app';
      return result.pass(
        [
          (scriptPage ?? page).evidenceText(
            names,
            `A post-purchase upsell app is installed (${names}).`,
          ),
        ],
        {
          summary: `Post-purchase app detected: ${names}.`,
          confidence: 0.8,
        },
      );
    }

    // Post-purchase offers happen after checkout, which we never visit; absence of app scripts on
    // the storefront is only a moderate signal.
    return result.fail(
      [
        page.evidenceMissing(
          'No post-purchase upsell app was detected on the storefront. (Post-purchase offers are shown after payment, so this is inferred from installed app scripts.)',
        ),
      ],
      {
        summary: 'No post-purchase upsell app detected.',
        confidence: 0.6,
      },
    );
  },
});
