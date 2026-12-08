import { ALL_CHECKS } from '@storelens/checks';
import {
  buildAudienceProfile,
  buildMarketInsights,
  buildMultiMarketInsights,
  buildPixelAudit,
  buildSiteSignals,
  type CapturedPage,
} from '@storelens/analytics';
import {
  computeCategoryScores,
  computeOverallScore,
  computePriorityScore,
  renderFixGuide,
  type FindingStatus,
} from '@storelens/shared';
import type { CaptureInsights } from './audience';
import {
  ALL_FEATURES,
  buildReportData,
  type AuditRowLike,
  type FindingRowLike,
  type ReportData,
} from './report-data';

/**
 * LIVE DEMO DATA — a sample audit of a FICTIONAL store ("Harbor & Pine", harbor-and-pine.example).
 *
 * Built from the real check library (titles, "why it matters", fix guides), the real scoring
 * functions and the real audience/SEO/analytics builders, so the demo exercises exactly the UI
 * and logic a real audit uses. Only the statuses, evidence notes and page snippets below are
 * invented, and every demo surface labels them as sample data. Never shown for a real store.
 */

export const DEMO_DOMAIN = 'harbor-and-pine.example';
const DEMO_URL = `https://${DEMO_DOMAIN}`;

/** Which checks the sample store fails (with a sample observation); everything else passes. */
const SAMPLE: Record<string, { status: FindingStatus; note: string }> = {
  'pdp.atc_above_fold_mobile': {
    status: 'fail',
    note: 'On a 390px screen the Add to cart button starts 1,140px down, below three image slides.',
  },
  'home.value_prop_above_fold': {
    status: 'fail',
    note: 'The first screen shows a lifestyle image and “New season” — no statement of what the store sells or why to buy here.',
  },
  'pdp.shipping_returns_near_atc': {
    status: 'fail',
    note: 'Shipping cost and the 30-day returns policy only appear in the footer.',
  },
  'pdp.trust_badges': {
    status: 'fail',
    note: 'No guarantee, secure-payment cue or payment icons near the button.',
  },
  'cart.free_shipping_bar': {
    status: 'fail',
    note: 'The cart drawer does not show progress toward the $75 free-shipping threshold.',
  },
  'global.lcp_mobile': {
    status: 'fail',
    note: 'Mobile Largest Contentful Paint 4.1 s (field data, 75th percentile) — the hero image is 1.8 MB.',
  },
  'cart.upsell': { status: 'fail', note: 'The cart drawer offers no complementary add-on.' },
  'pdp.bundle_or_volume_discount': {
    status: 'fail',
    note: 'No bundle or quantity-break offer on the product page.',
  },
  'pdp.delivery_estimate': { status: 'fail', note: 'No delivery date or window near the button.' },
  'global.popup_timing': {
    status: 'fail',
    note: 'A 10%-off email popup covers the homepage 1.2 s after a first visit on mobile.',
  },
  'pdp.overlay_blocks_buy': {
    status: 'fail',
    note: 'The chat bubble sits on top of the Add to cart button on mobile.',
  },
  'global.behaviour_analytics': {
    status: 'fail',
    note: 'No heatmap or session-recording tool (e.g. Microsoft Clarity) was found.',
  },
  'global.ab_testing_ready': {
    status: 'warning',
    note: 'No A/B testing tool found: changes cannot be proven with a split test yet.',
  },
  'pdp.reviews_near_title': {
    status: 'warning',
    note: 'Stars are shown, but 600px below the title, under the description.',
  },
  'global.search_visible': { status: 'warning', note: 'Search is hidden behind the mobile menu.' },
  'collection.filters_sort': {
    status: 'warning',
    note: 'Sorting exists but there are no size or colour filters.',
  },
  'global.cls': {
    status: 'warning',
    note: 'Layout shifts by 0.14 when the announcement bar loads.',
  },
  'global.page_weight': {
    status: 'warning',
    note: 'Home page transfers 4.6 MB with 31 third-party scripts.',
  },
  'aov.post_purchase_upsell': {
    status: 'not_detectable',
    note: 'Post-purchase offers run inside checkout, which a crawler cannot reach.',
  },
  'pdp.description_structure': {
    status: 'not_detectable',
    note: 'The description could not be read reliably on the sample page.',
  },
};

/** Sample shopper journey (no screenshots: the store is fictional). */
const DEMO_PAGES: NonNullable<AuditRowLike['pages']> = [
  {
    pageType: 'home',
    device: 'mobile',
    url: `${DEMO_URL}/`,
    finalUrl: null,
    screenshotUrls: {},
    metrics: {
      loadTimeMs: 3900,
      overlays: {
        watchedMs: 8000,
        popups: [
          {
            kind: 'discount',
            appearedAfterMs: 1200,
            coverage: 0.86,
            text: 'Get 10% off your first order — join the Harbor & Pine list',
            hasOffer: true,
            hasEmailInput: true,
            screenshot: null,
          },
        ],
        floating: [],
      },
    },
  },
  {
    pageType: 'collection',
    device: 'mobile',
    url: `${DEMO_URL}/collections/shirts`,
    finalUrl: null,
    screenshotUrls: {},
    metrics: { loadTimeMs: 2800 },
  },
  {
    pageType: 'product',
    device: 'mobile',
    url: `${DEMO_URL}/products/everyday-linen-shirt`,
    finalUrl: null,
    screenshotUrls: {},
    metrics: {
      loadTimeMs: 4400,
      overlays: {
        watchedMs: 0,
        popups: [],
        floating: [],
        atcCoveredBy: { kind: 'chat', label: 'Chat with us' },
      },
    },
  },
  {
    pageType: 'cart_drawer',
    device: 'mobile',
    url: `${DEMO_URL}/products/everyday-linen-shirt`,
    finalUrl: null,
    screenshotUrls: {},
    metrics: {},
  },
];

function demoRows(): {
  rows: FindingRowLike[];
  categoryScores: ReturnType<typeof computeCategoryScores>;
  overall: number | null;
} {
  const vars = {
    storeName: 'Harbor & Pine',
    themeName: 'Dawn',
    productName: 'Everyday Linen Shirt',
    freeShippingThreshold: '$75',
    currency: '$',
  };
  const rows: FindingRowLike[] = ALL_CHECKS.map((check, i) => {
    const m = check.meta;
    const sample = SAMPLE[m.id];
    const status: FindingStatus = sample?.status ?? 'pass';
    const confidence = status === 'not_detectable' ? 0 : status === 'warning' ? 0.8 : 0.95;
    return {
      id: `demo-${i}`,
      checkId: m.id,
      category: m.category,
      pageType: m.pageType,
      device: m.devices.includes('mobile') ? 'mobile' : 'desktop',
      status,
      impact: m.defaultImpact,
      effort: m.defaultEffort,
      confidence,
      priorityScore:
        status === 'fail' || status === 'warning'
          ? computePriorityScore(m.defaultImpact, m.defaultEffort, confidence)
          : 0,
      title: m.title,
      summary: sample?.note ?? null,
      whyItMatters: m.whyItMatters,
      personalizedTitle: null,
      personalizedWhy: null,
      evidence: sample
        ? [
            {
              kind: 'note',
              pageType: m.pageType,
              pageUrl: `${DEMO_URL}/`,
              note: `Sample observation: ${sample.note}`,
            },
          ]
        : [],
      fixGuide: renderFixGuide(m.fixGuide, vars),
      isAov: m.category === 'aov_levers',
      check: { uplift: m.uplift ?? null, upliftOverride: null },
    };
  });
  const categoryScores = computeCategoryScores(rows);
  return { rows, categoryScores, overall: computeOverallScore(categoryScores) };
}

const HOME_HTML = `<html lang="en-US"><head>
<title>Harbor &amp; Pine — Linen clothing made to last</title>
<meta name="description" content="Breathable linen shirts, trousers and dresses. Free US shipping over $75 and 30-day returns.">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-DEMO0001"></script>
<script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script>
</head><body></body></html>`;

const PRODUCT_HTML = `<html lang="en-US"><head>
<link rel="canonical" href="${DEMO_URL}/products/everyday-linen-shirt">
<meta property="og:title" content="Everyday Linen Shirt">
</head><body></body></html>`;

function demoInsights(): CaptureInsights {
  const pages: CapturedPage[] = [
    {
      pageType: 'home',
      url: `${DEMO_URL}/`,
      title: 'Harbor & Pine — Linen clothing made to last',
      html: HOME_HTML,
      lang: 'en-US',
      headings: [
        { level: 1, text: 'New season' },
        { level: 1, text: 'Linen, made to last' },
      ],
      jsonLd: [],
      images: [{ alt: 'Model in linen shirt' }, { alt: '' }],
      // Sample tracking traffic seen while loading the (fictional) homepage.
      pixelHits: [
        { key: 'ga4', count: 2, ids: ['G-DEMO0001'] },
        { key: 'klaviyo', count: 1, ids: [] },
      ],
    },
    {
      pageType: 'product',
      url: `${DEMO_URL}/products/everyday-linen-shirt`,
      title: 'Everyday Linen Shirt – Harbor & Pine',
      html: PRODUCT_HTML,
      lang: 'en-US',
      headings: [{ level: 1, text: 'Everyday Linen Shirt' }],
      jsonLd: [{ '@type': 'Product', name: 'Everyday Linen Shirt' }],
      images: [{ alt: 'Front' }, { alt: 'Back' }, { alt: '' }, { alt: '' }, { alt: 'Detail' }],
    },
  ];
  const haystack = `${HOME_HTML} <svg aria-labelledby="pi-shopify_pay"></svg><svg aria-labelledby="pi-apple_pay"></svg><svg aria-labelledby="pi-paypal"></svg> We ship across the US and internationally. Country/region: United States (USD $)`;
  return {
    // Sample store sells in the US (main), the UK and Germany: one report section per country.
    multiMarket: buildMultiMarketInsights({
      markets: ['US', 'GB', 'DE'],
      haystack,
      html: `${HOME_HTML}<link rel="alternate" hreflang="en-us" href="${DEMO_URL}/"><link rel="alternate" hreflang="en-gb" href="${DEMO_URL}/en-gb"><form id="localization_form"><select name="country_code"><option value="US">United States</option><option value="GB">United Kingdom</option><option value="DE">Germany</option></select></form>`,
      country: 'US',
      currency: 'USD',
      locale: 'en-US',
      failing: [{ checkId: 'pdp.delivery_estimate', title: 'Delivery estimate near Add to cart' }],
      shares: { US: 70, GB: 20, DE: 10 },
    }),
    // Sample footer: Shop Pay, Apple Pay and PayPal icons; no Klarna/Afterpay; ships to the EU.
    markets: buildMarketInsights({
      country: 'US',
      currency: 'USD',
      locale: 'en-US',
      haystack,
    }),
    signals: buildSiteSignals(pages),
    pixels: buildPixelAudit(pages),
    audience: buildAudienceProfile({
      domain: DEMO_DOMAIN,
      platform: 'shopify',
      currency: 'USD',
      country: 'US',
      locale: 'en-US',
      texts: [
        'Linen shirts, linen trousers and dresses for women and men. Sustainable, organic linen, ethically made. Free US shipping over $75. Gift wrapping available — the perfect gift for her or for him. Shirts, dresses, outfit ideas, shoes coming soon.',
      ],
      products: [
        {
          title: 'Everyday Linen Shirt',
          price: 68,
          compareAtPrice: null,
          productType: 'Shirts',
          vendor: 'Harbor & Pine',
        },
      ],
      apps: ['Judge.me', 'Klaviyo'],
    }),
  };
}

/** The complete demo report as the dashboard consumes it (viewer = share: full, read-only). */
export function loadDemoReport(now: Date = new Date()): {
  data: ReportData;
  insights: CaptureInsights;
} {
  const { rows, categoryScores, overall } = demoRows();
  const row: AuditRowLike = {
    id: 'demo',
    status: 'done',
    createdAt: now,
    finishedAt: now,
    overallScore: overall,
    isLimited: false,
    shareToken: 'demo',
    pdfStatus: null,
    pdfUrl: null,
    userId: null,
    categoryScores,
    store: {
      id: 'demo',
      url: DEMO_URL,
      domain: DEMO_DOMAIN,
      platform: 'shopify',
      themeName: 'Dawn',
    },
    findings: rows,
    pages: DEMO_PAGES,
  };
  // The demo shows every feature (it is a showcase, not a plan).
  const data = buildReportData(row, 'share', { features: ALL_FEATURES });
  // The demo has no share link or PDF of its own.
  return {
    data: { ...data, audit: { ...data.audit, shareToken: null, pdfUrl: null } },
    insights: demoInsights(),
  };
}
