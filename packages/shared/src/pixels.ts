/**
 * Tracking pixels and tags StoreLens recognises, in one place for the worker (which records the
 * tracking requests each page actually sends) and the report (which also looks for the script
 * on the page). `script` matches page HTML / script URLs: the tag is installed. `beacon` matches
 * request URLs: the tag fired while we loaded the page — including tags running inside Shopify's
 * sandboxed Customer Events (web pixels), which never appear in the page HTML.
 */
export type PixelCategory = 'analytics' | 'ads' | 'behaviour' | 'email_sms';

export interface PixelSpec {
  key: string;
  name: string;
  category: PixelCategory;
  script: RegExp;
  beacon?: RegExp;
  /** Query parameters that carry the account / pixel ID in beacon URLs. */
  idParams?: string[];
  /** ID pattern to pick out of page HTML when the script is inline (e.g. G-XXXX). */
  idInHtml?: RegExp;
  /** Why a store would want it, in one line. */
  purpose: string;
}

export const PIXELS: readonly PixelSpec[] = [
  {
    key: 'ga4',
    name: 'Google Analytics 4',
    category: 'analytics',
    script: /googletagmanager\.com\/gtag\/js\?id=G-|gtag\(\s*['"]config['"]\s*,\s*['"]G-/i,
    beacon: /(google-analytics\.com|analytics\.google\.com)\/(g|mp)\/collect/i,
    idParams: ['tid'],
    idInHtml: /\bG-[A-Z0-9]{6,12}\b/g,
    purpose: 'Traffic, funnels and revenue reporting; feeds Google Ads.',
  },
  {
    key: 'gtm',
    name: 'Google Tag Manager',
    category: 'analytics',
    script: /googletagmanager\.com\/gtm\.js|['"]GTM-[A-Z0-9]{4,}['"]/i,
    beacon: /googletagmanager\.com\/gtm\.js/i,
    idParams: ['id'],
    idInHtml: /\bGTM-[A-Z0-9]{4,10}\b/g,
    purpose: 'Manages other tags without theme edits.',
  },
  {
    key: 'google_ads',
    name: 'Google Ads conversion tag',
    category: 'ads',
    script: /gtag\/js\?id=AW-|['"]AW-\d{6,}['"]/i,
    beacon:
      /googleadservices\.com\/pagead\/conversion|googleads\.g\.doubleclick\.net\/pagead\/(viewthroughconversion|conversion)|google\.com\/pagead\/1p-(user-list|conversion)/i,
    idInHtml: /\bAW-\d{6,12}\b/g,
    purpose: 'Conversion tracking and remarketing for Google Ads (incl. Shopping/PMax).',
  },
  {
    key: 'meta',
    name: 'Meta Pixel (Facebook / Instagram)',
    category: 'ads',
    script: /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*['"]init['"]/i,
    beacon: /facebook\.com\/tr[/?]/i,
    idParams: ['id'],
    purpose: 'Conversion tracking and audiences for Facebook and Instagram ads.',
  },
  {
    key: 'tiktok',
    name: 'TikTok Pixel',
    category: 'ads',
    script: /analytics\.tiktok\.com\/i18n\/pixel|ttq\.load\(/i,
    beacon: /analytics\.tiktok\.com\/api\/v2\/pixel/i,
    purpose: 'Conversion tracking and audiences for TikTok ads.',
  },
  {
    key: 'pinterest',
    name: 'Pinterest Tag',
    category: 'ads',
    script: /s\.pinimg\.com\/ct\/core\.js|pintrk\(\s*['"]load['"]/i,
    beacon: /ct\.pinterest\.com\/(v3|user)/i,
    idParams: ['tid'],
    purpose: 'Conversion tracking for Pinterest ads.',
  },
  {
    key: 'snapchat',
    name: 'Snap Pixel',
    category: 'ads',
    script: /sc-static\.net\/scevent\.min\.js|snaptr\(\s*['"]init['"]/i,
    beacon: /tr\.snapchat\.com\/(p|cm)/i,
    purpose: 'Conversion tracking for Snapchat ads.',
  },
  {
    key: 'bing_uet',
    name: 'Microsoft Advertising (Bing UET)',
    category: 'ads',
    script: /bat\.bing\.com\/bat\.js/i,
    beacon: /bat\.bing\.com\/action/i,
    idParams: ['ti'],
    purpose: 'Conversion tracking for Microsoft / Bing ads.',
  },
  {
    key: 'reddit',
    name: 'Reddit Pixel',
    category: 'ads',
    script: /redditstatic\.com\/ads\/pixel\.js|rdt\(\s*['"]init['"]/i,
    beacon: /alb\.reddit\.com\/rp\.gif|pixel-config\.reddit\.com/i,
    idParams: ['id'],
    purpose: 'Conversion tracking for Reddit ads.',
  },
  {
    key: 'x_twitter',
    name: 'X (Twitter) Pixel',
    category: 'ads',
    script: /static\.ads-twitter\.com\/uwt\.js|twq\(\s*['"]config['"]/i,
    beacon: /analytics\.twitter\.com\/i\/adsct|t\.co\/1\/i\/adsct/i,
    idParams: ['txn_id'],
    purpose: 'Conversion tracking for X ads.',
  },
  {
    key: 'linkedin',
    name: 'LinkedIn Insight Tag',
    category: 'ads',
    script: /snap\.licdn\.com\/li\.lms-analytics/i,
    beacon: /px\.ads\.linkedin\.com\/collect/i,
    idParams: ['pid'],
    purpose: 'Conversion tracking for LinkedIn ads (mostly B2B).',
  },
  {
    key: 'clarity',
    name: 'Microsoft Clarity',
    category: 'behaviour',
    script: /clarity\.ms\/tag\//i,
    beacon: /\.clarity\.ms\/collect/i,
    purpose: 'Free heatmaps and session recordings.',
  },
  {
    key: 'hotjar',
    name: 'Hotjar',
    category: 'behaviour',
    script: /static\.hotjar\.com\/c\/hotjar-/i,
    beacon: /(in|content|vc|metrics)\.hotjar\.(com|io)/i,
    purpose: 'Heatmaps, recordings and on-site surveys.',
  },
  {
    key: 'lucky_orange',
    name: 'Lucky Orange',
    category: 'behaviour',
    script: /tools\.luckyorange\.com|luckyorange\.(com|net)\/[^"']*\.js/i,
    beacon: /\.luckyorange\.(com|net)\//i,
    purpose: 'Heatmaps and session recordings.',
  },
  {
    key: 'triple_whale',
    name: 'Triple Whale pixel',
    category: 'analytics',
    script: /triplewhale|triplepixel/i,
    beacon: /api\.config-security\.com|trekkie\.triplewhale/i,
    purpose: 'Ad attribution across channels.',
  },
  {
    key: 'elevar',
    name: 'Elevar',
    category: 'analytics',
    script: /getelevar\.com|elevar-/i,
    beacon: /\.getelevar\.com\//i,
    purpose: 'Server-side tracking and data-layer accuracy for GA4 / ad pixels.',
  },
  {
    key: 'klaviyo',
    name: 'Klaviyo',
    category: 'email_sms',
    script: /static\.klaviyo\.com\/onsite\/js/i,
    beacon: /a\.klaviyo\.com\/(client|api)\//i,
    purpose: 'Email/SMS flows (abandoned cart, browse abandonment).',
  },
  {
    key: 'attentive',
    name: 'Attentive',
    category: 'email_sms',
    script: /cdn\.attn\.tv/i,
    beacon: /events\.attentivemobile\.com/i,
    purpose: 'SMS marketing and sign-up units.',
  },
  {
    key: 'omnisend',
    name: 'Omnisend',
    category: 'email_sms',
    script: /omnisnippet|omnisrc\.com|omnisend\.com\/inshop/i,
    beacon: /omnisrc\.com|wt\.omnisendlink\.com/i,
    purpose: 'Email/SMS automation.',
  },
  {
    key: 'postscript',
    name: 'Postscript',
    category: 'email_sms',
    script: /sdk\.postscript\.io/i,
    beacon: /\.postscript\.io\//i,
    purpose: 'SMS marketing for Shopify.',
  },
];

export const PIXEL_BY_KEY: Readonly<Record<string, PixelSpec>> = Object.fromEntries(
  PIXELS.map((p) => [p.key, p]),
);

export interface PixelHit {
  key: string;
  /** Tracking requests seen for this tag while the page loaded. */
  count: number;
  /** Account / pixel IDs seen in those requests (deduplicated, max 5). */
  ids: string[];
}

/** Classify one request URL; null when it is not a known tracking request. */
export function classifyPixelRequest(url: string): { key: string; id: string | null } | null {
  for (const p of PIXELS) {
    if (!p.beacon || !p.beacon.test(url)) continue;
    let id: string | null = null;
    if (p.idParams) {
      try {
        const u = new URL(url);
        for (const param of p.idParams) {
          const v = u.searchParams.get(param);
          if (v && v.length <= 64) {
            id = v;
            break;
          }
        }
      } catch {
        /* not a URL: no id */
      }
    }
    return { key: p.key, id };
  }
  return null;
}
