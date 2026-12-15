import type { AppCategory, DetectedApp } from '@storelens/shared';

/**
 * Third-party app signatures by script host/URL fragment. Names are used only to tell the
 * merchant what we detected; fix guides recommend app *categories*, never specific vendors
 * (PRD §5). Keep patterns specific enough to avoid false positives.
 */
export interface AppSignature {
  name: string;
  category: AppCategory;
  /** Matched against each external script URL (lowercased). */
  pattern: RegExp;
}

export const KNOWN_APPS: readonly AppSignature[] = [
  // Reviews
  { name: 'Judge.me', category: 'reviews', pattern: /judge\.?me/ },
  { name: 'Loox', category: 'reviews', pattern: /loox\.io/ },
  { name: 'Yotpo Reviews', category: 'reviews', pattern: /yotpo\.com/ },
  { name: 'Stamped', category: 'reviews', pattern: /stamped\.io/ },
  { name: 'Okendo', category: 'reviews', pattern: /okendo\.io/ },
  { name: 'REVIEWS.io', category: 'reviews', pattern: /reviews\.io/ },
  { name: 'Trustpilot', category: 'reviews', pattern: /trustpilot\.com/ },
  { name: 'Fera', category: 'reviews', pattern: /fera\.ai/ },
  { name: 'Junip', category: 'reviews', pattern: /juniphq\.com/ },
  { name: 'Ali Reviews', category: 'reviews', pattern: /alireviews\.io/ },
  {
    name: 'Shopify Product Reviews',
    category: 'reviews',
    pattern: /shopify_product_reviews|spr\.js/,
  },

  // Subscriptions
  {
    name: 'Recharge',
    category: 'subscriptions',
    pattern: /rechargecdn\.com|rechargepayments\.com|rechargeapps\.com/,
  },
  { name: 'Skio', category: 'subscriptions', pattern: /skio\.com/ },
  {
    name: 'Loop Subscriptions',
    category: 'subscriptions',
    pattern: /loopsubscriptions\.com|loopwork\.co/,
  },
  { name: 'Seal Subscriptions', category: 'subscriptions', pattern: /sealsubscriptions\.com/ },
  { name: 'Appstle Subscriptions', category: 'subscriptions', pattern: /appstle\.com/ },
  {
    name: 'Bold Subscriptions',
    category: 'subscriptions',
    pattern: /bold-subscriptions|boldsubscriptions/,
  },
  { name: 'Stay Ai', category: 'subscriptions', pattern: /stay\.ai|retextion\.com/ },
  { name: 'Smartrr', category: 'subscriptions', pattern: /smartrr\.com/ },
  { name: 'Ordergroove', category: 'subscriptions', pattern: /ordergroove\.com/ },

  // Upsell / cross-sell
  { name: 'Rebuy', category: 'upsell_cross_sell', pattern: /rebuyengine\.com/ },
  { name: 'Bold Upsell', category: 'upsell_cross_sell', pattern: /boldapps\.net|shappify\.com/ },
  { name: 'Honeycomb Upsell', category: 'upsell_cross_sell', pattern: /conversionbear\.com/ },
  { name: 'Selleasy', category: 'upsell_cross_sell', pattern: /logbase\.io/ },
  {
    name: 'Frequently Bought Together',
    category: 'upsell_cross_sell',
    pattern: /codeblackbelt\.com/,
  },
  { name: 'Candy Rack', category: 'upsell_cross_sell', pattern: /candyrack\.com|digismoothie/ },
  {
    name: 'Shopify Search & Discovery',
    category: 'upsell_cross_sell',
    pattern: /search-and-discovery|product-recommendations/,
  },

  // Bundles / volume discounts
  { name: 'PickyStory', category: 'bundles_volume_discounts', pattern: /pickystory\.com/ },
  { name: 'Fast Bundle', category: 'bundles_volume_discounts', pattern: /fastbundle\.co/ },
  {
    name: 'Bundler',
    category: 'bundles_volume_discounts',
    pattern: /bundler\.nice-team\.net|bundler-app/,
  },
  {
    name: 'Kaching Bundles',
    category: 'bundles_volume_discounts',
    pattern: /kachingappz|kaching-bundles/,
  },
  {
    name: 'Pumper Bundles',
    category: 'bundles_volume_discounts',
    pattern: /pumperapp|pumper-bundles/,
  },

  // Post-purchase
  { name: 'ReConvert', category: 'post_purchase', pattern: /reconvert\.io/ },
  { name: 'AfterSell', category: 'post_purchase', pattern: /aftersell\.com/ },
  { name: 'Zipify OneClickUpsell', category: 'post_purchase', pattern: /zipify\.com/ },
  { name: 'CartHook', category: 'post_purchase', pattern: /carthook\.com/ },

  // Free shipping bar
  { name: 'Hextom Free Shipping Bar', category: 'free_shipping_bar', pattern: /hextom\.com/ },
  {
    name: 'Essential Free Shipping Bar',
    category: 'free_shipping_bar',
    pattern: /essential-apps|essentialapps/,
  },

  // Live chat
  {
    name: 'Shopify Inbox',
    category: 'live_chat',
    pattern: /shopifycloud\/shop_chat|inbox\.shopify/,
  },
  { name: 'Gorgias Chat', category: 'live_chat', pattern: /gorgias\.(chat|com)/ },
  { name: 'Tidio', category: 'live_chat', pattern: /tidio\.co/ },
  { name: 'Zendesk', category: 'live_chat', pattern: /zdassets\.com|zendesk\.com/ },
  { name: 'Intercom', category: 'live_chat', pattern: /intercom\.io|intercomcdn\.com/ },
  { name: 'Crisp', category: 'live_chat', pattern: /crisp\.chat/ },
  { name: 'Tawk.to', category: 'live_chat', pattern: /tawk\.to/ },
  { name: 'LiveChat', category: 'live_chat', pattern: /livechatinc\.com/ },
  { name: 'Richpanel', category: 'live_chat', pattern: /richpanel\.com/ },

  // Email / SMS marketing
  { name: 'Klaviyo', category: 'email_sms_marketing', pattern: /klaviyo\.com/ },
  { name: 'Privy', category: 'email_sms_marketing', pattern: /privy\.com/ },
  { name: 'Omnisend', category: 'email_sms_marketing', pattern: /omnisend\.com/ },
  { name: 'Postscript', category: 'email_sms_marketing', pattern: /postscript\.io/ },
  { name: 'Attentive', category: 'email_sms_marketing', pattern: /attn\.tv|attentive\.com/ },
  {
    name: 'Mailchimp',
    category: 'email_sms_marketing',
    pattern: /chimpstatic\.com|mailchimp\.com/,
  },
  { name: 'Justuno', category: 'email_sms_marketing', pattern: /justuno\.com/ },

  // Loyalty
  { name: 'Smile.io', category: 'loyalty', pattern: /smile\.io/ },
  { name: 'LoyaltyLion', category: 'loyalty', pattern: /loyaltylion\.(com|net)/ },
  { name: 'Yotpo Loyalty', category: 'loyalty', pattern: /swellrewards\.com/ },
  { name: 'Rivo', category: 'loyalty', pattern: /rivo\.io|booster-apps/ },

  // Search & filters
  { name: 'Searchanise', category: 'search_filters', pattern: /searchanise\.com/ },
  { name: 'Boost Commerce', category: 'search_filters', pattern: /boostcommerce\.net|boost-pfs/ },
  { name: 'Klevu', category: 'search_filters', pattern: /klevu\.com/ },
  { name: 'Algolia', category: 'search_filters', pattern: /algolia\.net|algolianet\.com/ },
  {
    name: 'Fast Simon',
    category: 'search_filters',
    pattern: /instantsearchplus\.com|fastsimon\.com/,
  },
  { name: 'Searchspring', category: 'search_filters', pattern: /searchspring\.(net|io)/ },

  // Urgency / countdown
  {
    name: 'Hextom Countdown Timer',
    category: 'countdown_urgency',
    pattern: /hextom\.com\/.*(countdown|timer)/,
  },
  {
    name: 'Essential Countdown Timer',
    category: 'countdown_urgency',
    pattern: /essential.*(countdown|timer)/,
  },

  // Trust badges
  { name: 'TrustedSite', category: 'trust_badges', pattern: /trustedsite\.com/ },
  { name: 'McAfee SECURE', category: 'trust_badges', pattern: /mcafeesecure\.com/ },

  // Buy now, pay later (payment messaging on PDP)
  { name: 'Klarna', category: 'payments_bnpl', pattern: /klarna(services|cdn)?\.com|klarna\.com/ },
  {
    name: 'Afterpay / Clearpay',
    category: 'payments_bnpl',
    pattern: /afterpay\.com|clearpay\.co\.uk/,
  },
  { name: 'Sezzle', category: 'payments_bnpl', pattern: /sezzle\.com/ },
  { name: 'Affirm', category: 'payments_bnpl', pattern: /affirm\.com/ },

  // Analytics / heatmaps
  { name: 'Hotjar', category: 'analytics', pattern: /hotjar\.com/ },
  { name: 'Microsoft Clarity', category: 'analytics', pattern: /clarity\.ms/ },
  { name: 'Lucky Orange', category: 'analytics', pattern: /luckyorange\.(com|net)/ },
  { name: 'Triple Whale', category: 'analytics', pattern: /triplewhale\.com/ },
  { name: 'Google Tag Manager', category: 'analytics', pattern: /googletagmanager\.com/ },
  { name: 'Google Analytics', category: 'analytics', pattern: /google-analytics\.com|\/gtag\/js/ },
  { name: 'Meta Pixel', category: 'analytics', pattern: /connect\.facebook\.net/ },
  { name: 'TikTok Pixel', category: 'analytics', pattern: /analytics\.tiktok\.com/ },
  { name: 'Pinterest Tag', category: 'analytics', pattern: /pintrk|s\.pinimg\.com\/ct/ },
  { name: 'Snap Pixel', category: 'analytics', pattern: /sc-static\.net/ },

  // Page builders
  { name: 'PageFly', category: 'page_builder', pattern: /pagefly\.io/ },
  { name: 'GemPages', category: 'page_builder', pattern: /gempages\.net/ },
  { name: 'Shogun', category: 'page_builder', pattern: /getshogun\.com/ },
  { name: 'Replo', category: 'page_builder', pattern: /replo\.app/ },
];

/** Detect known apps from a list of script URLs (deduplicated by app name). */
export function detectApps(scriptUrls: readonly string[]): DetectedApp[] {
  const found = new Map<string, DetectedApp>();
  for (const url of scriptUrls) {
    const lower = url.toLowerCase();
    for (const sig of KNOWN_APPS) {
      if (found.has(sig.name)) continue;
      if (sig.pattern.test(lower)) {
        found.set(sig.name, {
          name: sig.name,
          category: sig.category,
          matchedOn: url.slice(0, 2048),
        });
      }
    }
  }
  return [...found.values()];
}

/** Hosts that are part of the platform/CDN rather than "third-party apps". */
export const PLATFORM_HOST_RE =
  /(^|\.)shopify(cdn|cloud)?\.com$|(^|\.)shopifycdn\.(com|net)$|(^|\.)shopifysvc\.com$|(^|\.)myshopify\.com$|(^|\.)shop\.app$|(^|\.)shopifyapps\.com$/i;

/** Well-known infrastructure hosts that are not merchant-installed apps. */
export const INFRA_HOST_RE =
  /(^|\.)(googleapis|gstatic|cloudflare|cloudflareinsights|jsdelivr|unpkg|cdnjs|typekit|fonts\.net|polyfill\.io)\.(com|net|io)$/i;
