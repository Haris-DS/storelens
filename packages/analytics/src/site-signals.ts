/**
 * SEO and measurement (analytics) signals from captured public pages.
 *
 * Deterministic, evidence-only: every check cites what was (or was not) found in the page HTML,
 * headings, structured data or loaded scripts. Anything that cannot be read is
 * `not_detectable`, never guessed. Absence of a tracking tag is reported as "not detected on
 * public pages" — tags behind cookie consent or loaded server-side are invisible to a crawler.
 */

export type SignalStatus = 'pass' | 'fail' | 'not_detectable';

export interface CapturedPage {
  pageType: string;
  url: string;
  title?: string | null;
  /** Raw HTML snapshot (may be truncated; the <head> is always at the start). */
  html?: string | null;
  lang?: string | null;
  headings?: Array<{ level: number; text: string }>;
  jsonLd?: unknown[];
  scriptHosts?: string[];
  scriptSrcs?: string[];
  /** Visible images with their alt text ('' = empty alt, undefined = missing). */
  images?: Array<{ alt?: string | null }>;
}

export interface SignalCheck {
  key: string;
  label: string;
  status: SignalStatus;
  /** What we found, in plain words. */
  detail: string;
  /** Business weight 1–5 used for the lens score. */
  weight: number;
  /** What to do when it fails. */
  fix: string;
}

export interface TrackingTool {
  key: string;
  name: string;
  category: 'analytics' | 'tag_manager' | 'ads_pixel' | 'behavior' | 'email_sms';
  detected: boolean;
  evidence: string | null;
}

export interface SiteSignals {
  seo: SignalCheck[];
  analytics: { tools: TrackingTool[]; checks: SignalCheck[]; limitations: string[] };
}

// ---------------------------------------------------------------------------------------------
// HTML helpers (regex on the head excerpt: small, dependency-free, good enough for meta tags)

function headOf(html: string): string {
  const end = html.search(/<\/head>/i);
  return end > 0 ? html.slice(0, end) : html.slice(0, 200_000);
}

function metaContent(html: string, attr: 'name' | 'property', value: string): string | null {
  const head = headOf(html);
  const re = new RegExp(`<meta\\b[^>]*\\b${attr}\\s*=\\s*["']${value}["'][^>]*>`, 'i');
  const tag = re.exec(head)?.[0];
  if (!tag) return null;
  const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
  return content == null ? null : decodeEntities(content).trim();
}

function hasCanonical(html: string): string | null {
  const tag = /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i.exec(headOf(html))?.[0];
  return tag ? (/\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? '') : null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Flatten JSON-LD (arrays, @graph) and collect @type values. */
function jsonLdTypes(
  items: unknown[] | undefined,
): Array<{ type: string; node: Record<string, unknown> }> {
  const out: Array<{ type: string; node: Record<string, unknown> }> = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (!v || typeof v !== 'object') return;
    const node = v as Record<string, unknown>;
    const t = node['@type'];
    for (const type of Array.isArray(t) ? t : [t])
      if (typeof type === 'string') out.push({ type, node });
    if (node['@graph']) visit(node['@graph']);
  };
  visit(items ?? []);
  return out;
}

function page(pages: CapturedPage[], type: string): CapturedPage | undefined {
  return pages.find((p) => p.pageType === type);
}

const nd = (key: string, label: string, weight: number, fix: string, why: string): SignalCheck => ({
  key,
  label,
  status: 'not_detectable',
  detail: why,
  weight,
  fix,
});

// ---------------------------------------------------------------------------------------------
// SEO

export function seoChecks(pages: CapturedPage[]): SignalCheck[] {
  const home = page(pages, 'home');
  const product = page(pages, 'product');
  const checks: SignalCheck[] = [];

  // 1. Title tag
  {
    const label = 'Homepage title tag is descriptive (15–65 characters)';
    const fix =
      'Write a unique title with your brand and main product category, ideally 30–60 characters.';
    const title = home?.title?.trim();
    if (!home) checks.push(nd('seo.title', label, 4, fix, 'The homepage could not be captured.'));
    else if (!title)
      checks.push({
        key: 'seo.title',
        label,
        status: 'fail',
        detail: 'No <title> found on the homepage.',
        weight: 4,
        fix,
      });
    else {
      const ok = title.length >= 15 && title.length <= 65;
      checks.push({
        key: 'seo.title',
        label,
        status: ok ? 'pass' : 'fail',
        detail: `“${title.slice(0, 90)}” (${title.length} characters).`,
        weight: 4,
        fix,
      });
    }
  }

  // 2. Meta description
  {
    const label = 'Homepage has a meta description (50–170 characters)';
    const fix =
      'Add a meta description that states what you sell and why to buy from you; it is the search-result pitch.';
    if (!home?.html)
      checks.push(
        nd('seo.meta_description', label, 3, fix, 'The homepage HTML was not available.'),
      );
    else {
      const d = metaContent(home.html, 'name', 'description');
      const ok = d != null && d.length >= 50 && d.length <= 170;
      checks.push({
        key: 'seo.meta_description',
        label,
        status: ok ? 'pass' : 'fail',
        detail: d
          ? `“${d.slice(0, 120)}${d.length > 120 ? '…' : ''}” (${d.length} characters).`
          : 'No meta description found.',
        weight: 3,
        fix,
      });
    }
  }

  // 3. One H1 on home and product
  for (const [p, key, label] of [
    [home, 'seo.h1_home', 'Homepage has exactly one H1 heading'],
    [product, 'seo.h1_product', 'Product page has exactly one H1 (the product name)'],
  ] as const) {
    const fix =
      'Use a single H1 per page (the product name on product pages) and H2/H3 for sections.';
    if (!p?.headings) {
      checks.push(nd(key, label, 2, fix, 'The page headings were not captured.'));
      continue;
    }
    const h1 = p.headings.filter((h) => h.level === 1);
    checks.push({
      key,
      label,
      status: h1.length === 1 ? 'pass' : 'fail',
      detail:
        h1.length === 0
          ? 'No H1 found.'
          : h1.length === 1
            ? `H1: “${h1[0]?.text.slice(0, 80)}”.`
            : `${h1.length} H1 headings found.`,
      weight: 2,
      fix,
    });
  }

  // 4. Product structured data
  {
    const label = 'Product page has Product structured data with price';
    const fix =
      'Output schema.org Product JSON-LD with offers (price, currency, availability) — most Shopify themes can; check apps that strip it.';
    if (!product)
      checks.push(
        nd('seo.product_schema', label, 4, fix, 'The product page could not be captured.'),
      );
    else {
      const prod = jsonLdTypes(product.jsonLd).find((t) => /^Product$/i.test(t.type));
      const offers = prod?.node.offers;
      checks.push({
        key: 'seo.product_schema',
        label,
        status: prod && offers ? 'pass' : 'fail',
        detail: prod
          ? offers
            ? 'Product JSON-LD with offers found.'
            : 'Product JSON-LD found but without offers/price.'
          : 'No Product JSON-LD found.',
        weight: 4,
        fix,
      });
    }
  }

  // 5. Canonical
  {
    const label = 'Product page declares a canonical URL';
    const fix =
      'Add <link rel="canonical"> pointing at the clean product URL so variant/collection URLs do not split ranking.';
    if (!product?.html)
      checks.push(nd('seo.canonical', label, 2, fix, 'The product page HTML was not available.'));
    else {
      const c = hasCanonical(product.html);
      checks.push({
        key: 'seo.canonical',
        label,
        status: c ? 'pass' : 'fail',
        detail: c ? `Canonical: ${c.slice(0, 100)}` : 'No canonical link found.',
        weight: 2,
        fix,
      });
    }
  }

  // 6. Open Graph for sharing
  {
    const label = 'Product page has Open Graph title and image (social sharing)';
    const fix =
      'Add og:title and og:image so links shared on social and messaging apps show the product photo.';
    if (!product?.html)
      checks.push(nd('seo.open_graph', label, 1, fix, 'The product page HTML was not available.'));
    else {
      const t = metaContent(product.html, 'property', 'og:title');
      const i = metaContent(product.html, 'property', 'og:image');
      checks.push({
        key: 'seo.open_graph',
        label,
        status: t && i ? 'pass' : 'fail',
        detail:
          t && i
            ? 'og:title and og:image present.'
            : `Missing: ${[!t && 'og:title', !i && 'og:image'].filter(Boolean).join(', ')}.`,
        weight: 1,
        fix,
      });
    }
  }

  // 7. Image alt text
  {
    const label = 'Product page images have alt text (≥ 80%)';
    const fix =
      'Add descriptive alt text to product images (Shopify: Products → media → Add alt text). It helps image search and screen readers.';
    const imgs = product?.images ?? [];
    if (!product || imgs.length === 0)
      checks.push(
        nd('seo.image_alt', label, 2, fix, 'No visible images were captured on the product page.'),
      );
    else {
      const withAlt = imgs.filter((i) => (i.alt ?? '').trim().length > 0).length;
      const ratio = withAlt / imgs.length;
      checks.push({
        key: 'seo.image_alt',
        label,
        status: ratio >= 0.8 ? 'pass' : 'fail',
        detail: `${withAlt} of ${imgs.length} visible images have alt text (${Math.round(ratio * 100)}%).`,
        weight: 2,
        fix,
      });
    }
  }

  // 8. Language
  {
    const label = 'Page language is declared (<html lang>)';
    const fix =
      'Set the store language in Shopify (Settings → Languages) so the theme outputs <html lang>.';
    if (!home) checks.push(nd('seo.lang', label, 1, fix, 'The homepage could not be captured.'));
    else
      checks.push({
        key: 'seo.lang',
        label,
        status: home.lang ? 'pass' : 'fail',
        detail: home.lang ? `lang="${home.lang}".` : 'No lang attribute.',
        weight: 1,
        fix,
      });
  }

  return checks;
}

// ---------------------------------------------------------------------------------------------
// Analytics / measurement

const TOOLS: Array<{
  key: string;
  name: string;
  category: TrackingTool['category'];
  patterns: RegExp[];
}> = [
  {
    key: 'ga4',
    name: 'Google Analytics 4',
    category: 'analytics',
    patterns: [
      /googletagmanager\.com\/gtag\/js\?id=G-[A-Z0-9]+/i,
      /gtag\(\s*['"]config['"]\s*,\s*['"]G-[A-Z0-9]+/i,
    ],
  },
  {
    key: 'gtm',
    name: 'Google Tag Manager',
    category: 'tag_manager',
    patterns: [/googletagmanager\.com\/gtm\.js/i, /GTM-[A-Z0-9]{4,}/],
  },
  {
    key: 'meta',
    name: 'Meta Pixel',
    category: 'ads_pixel',
    patterns: [/connect\.facebook\.net\/[^"']*fbevents\.js/i, /fbq\(\s*['"]init['"]/i],
  },
  {
    key: 'tiktok',
    name: 'TikTok Pixel',
    category: 'ads_pixel',
    patterns: [/analytics\.tiktok\.com/i],
  },
  {
    key: 'google_ads',
    name: 'Google Ads conversion tag',
    category: 'ads_pixel',
    patterns: [/gtag\/js\?id=AW-\d+/i, /['"]AW-\d{6,}['"]/],
  },
  {
    key: 'pinterest',
    name: 'Pinterest Tag',
    category: 'ads_pixel',
    patterns: [/s\.pinimg\.com\/ct\//i],
  },
  {
    key: 'clarity',
    name: 'Microsoft Clarity',
    category: 'behavior',
    patterns: [/clarity\.ms\/tag/i, /www\.clarity\.ms/i],
  },
  {
    key: 'hotjar',
    name: 'Hotjar',
    category: 'behavior',
    patterns: [/static\.hotjar\.com/i, /script\.hotjar\.com/i],
  },
  {
    key: 'klaviyo',
    name: 'Klaviyo',
    category: 'email_sms',
    patterns: [/static\.klaviyo\.com/i, /klaviyo\.com\/onsite/i],
  },
];

export function detectTracking(pages: CapturedPage[]): TrackingTool[] {
  const haystacks = pages.map((p) => ({
    page: p.pageType,
    text: [
      ...(p.scriptSrcs ?? []),
      ...(p.scriptHosts ?? []),
      p.html ? headOf(p.html) : '',
      p.html ?? '',
    ].join('\n'),
  }));
  return TOOLS.map((t) => {
    for (const h of haystacks) {
      for (const re of t.patterns) {
        const m = re.exec(h.text);
        if (m)
          return {
            key: t.key,
            name: t.name,
            category: t.category,
            detected: true,
            evidence: `${m[0].slice(0, 80)} on the ${h.page} page`,
          };
      }
    }
    return { key: t.key, name: t.name, category: t.category, detected: false, evidence: null };
  });
}

export function analyticsChecks(tools: TrackingTool[], pagesCaptured: number): SignalCheck[] {
  if (pagesCaptured === 0)
    return [
      nd(
        'analytics.capture',
        'Tracking setup could be inspected',
        5,
        'Re-run the audit.',
        'No page captures were available.',
      ),
    ];
  const has = (k: string) => tools.find((t) => t.key === k)?.detected ?? false;
  const any = (cat: TrackingTool['category']) =>
    tools.filter((t) => t.category === cat && t.detected);
  const pixels = any('ads_pixel');
  const behavior = any('behavior');
  const email = any('email_sms');
  return [
    {
      key: 'analytics.ga4',
      label: 'Google Analytics 4 is installed',
      status: has('ga4') || has('gtm') ? 'pass' : 'fail',
      detail: has('ga4')
        ? 'GA4 tag detected.'
        : has('gtm')
          ? 'No direct GA4 tag, but Google Tag Manager is present (GA4 may be configured inside it).'
          : 'No GA4 or Google Tag Manager detected on public pages.',
      weight: 5,
      fix: 'Connect GA4 through Shopify’s Google & YouTube channel (or GTM) and confirm the e-commerce events view_item, add_to_cart, begin_checkout and purchase arrive in GA4 DebugView.',
    },
    {
      key: 'analytics.ad_pixels',
      label: 'Ad-platform conversion tracking (Meta, TikTok, Google Ads, Pinterest)',
      status: pixels.length > 0 ? 'pass' : 'fail',
      detail: pixels.length
        ? `Detected: ${pixels.map((p) => p.name).join(', ')}.`
        : 'No ad-platform pixels detected on public pages.',
      weight: 3,
      fix: 'If you run paid ads, install each platform’s pixel through its Shopify sales channel so campaigns optimize for purchases, not clicks.',
    },
    {
      key: 'analytics.behavior',
      label: 'Behaviour analytics (heatmaps / session recordings)',
      status: behavior.length > 0 ? 'pass' : 'fail',
      detail: behavior.length
        ? `Detected: ${behavior.map((p) => p.name).join(', ')}.`
        : 'No heatmap or session-recording tool detected.',
      weight: 3,
      fix: 'Add Microsoft Clarity (free) to see where shoppers hesitate on product and cart pages — it validates the findings in this report.',
    },
    {
      key: 'analytics.email',
      label: 'Email/SMS capture platform',
      status: email.length > 0 ? 'pass' : 'fail',
      detail: email.length
        ? `Detected: ${email.map((p) => p.name).join(', ')}.`
        : 'No email/SMS marketing platform script detected (Shopify Email may still be in use).',
      weight: 2,
      fix: 'Capture emails with a signup offer and run abandoned-cart and browse-abandonment flows — the cheapest recovered revenue in e-commerce.',
    },
  ];
}

export const ANALYTICS_LIMITATIONS = [
  'We can see which tags load on public pages. Whether events (add_to_cart, begin_checkout, purchase) fire correctly can only be verified with GA4 access or a test order.',
  'Tags that load only after cookie consent, or are sent server-side (e.g. Shopify Customer Events, Conversions API), are not visible to our crawler.',
];

export function buildSiteSignals(pages: CapturedPage[]): SiteSignals {
  const tools = detectTracking(pages);
  return {
    seo: seoChecks(pages),
    analytics: {
      tools,
      checks: analyticsChecks(tools, pages.length),
      limitations: ANALYTICS_LIMITATIONS,
    },
  };
}

/** Weighted pass ratio (0–100) over detectable checks; null when nothing was detectable. */
export function signalScore(checks: SignalCheck[]): number | null {
  const scorable = checks.filter((c) => c.status !== 'not_detectable');
  const total = scorable.reduce((a, c) => a + c.weight, 0);
  if (total === 0) return null;
  const passed = scorable.filter((c) => c.status === 'pass').reduce((a, c) => a + c.weight, 0);
  return Math.round((passed / total) * 100);
}
