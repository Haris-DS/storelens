/**
 * Per-country report for stores that sell (or split-test) in several markets.
 *
 * Everything here is either OBSERVED on the captured storefront (payment methods shown,
 * country storefronts declared with hreflang, a country selector, the currency prices are
 * shown in) or a labelled market PRACTICE / test HYPOTHESIS. We never claim per-country
 * conversion or sales figures: those need the store's own analytics.
 *
 * Important limit, stated in the report: the storefront is captured once, from the audit
 * server's location (United States). Prices, payment buttons and banners that a store shows
 * only to visitors from another country are not visible to us.
 */
import { COUNTRY_BY_CODE } from './countries';
import {
  buildMarketInsights,
  playbookFor,
  type MarketPlaybook,
  type MarketTactic,
  type PaymentCheck,
} from './markets';

export const MAX_MARKETS = 6;

/** Local currency per playbook market (euro markets share EUR). */
export const MARKET_CURRENCY: Record<string, string> = {
  US: 'USD',
  CA: 'CAD',
  GB: 'GBP',
  IE: 'EUR',
  DE: 'EUR',
  NL: 'EUR',
  BE: 'EUR',
  FR: 'EUR',
  ES: 'EUR',
  IT: 'EUR',
  SE: 'SEK',
  AE: 'AED',
  SA: 'SAR',
  PK: 'PKR',
  IN: 'INR',
  SG: 'SGD',
  JP: 'JPY',
  AU: 'AUD',
  NZ: 'NZD',
};

/** Language a localized storefront for the market would normally use (for hreflang matching). */
const MARKET_LANGUAGES: Record<string, string[]> = {
  US: ['en'],
  CA: ['en', 'fr'],
  GB: ['en'],
  IE: ['en'],
  DE: ['de'],
  NL: ['nl'],
  BE: ['nl', 'fr'],
  FR: ['fr'],
  ES: ['es'],
  IT: ['it'],
  SE: ['sv'],
  AE: ['ar', 'en'],
  SA: ['ar'],
  PK: ['ur', 'en'],
  IN: ['hi', 'en'],
  SG: ['en'],
  JP: ['ja'],
  AU: ['en'],
  NZ: ['en'],
};

export type LocalizationStatus = 'dedicated' | 'selector' | 'none';

export interface MarketLocalization {
  status: LocalizationStatus;
  /** What we saw, in plain words. */
  evidence: string;
  /** Whether prices were shown in this market's currency when we captured the store. */
  localCurrencyShown: boolean;
}

export interface MarketAction {
  title: string;
  detail: string;
  priority: 'high' | 'medium';
  /** observed = seen (or missing) on the storefront; audit = from a failing store check. */
  source: 'observed' | 'audit';
}

export interface MarketAbTest {
  name: string;
  hypothesis: string;
  change: string;
  metric: string;
  audience: string;
  /** Payment methods at checkout cannot be split cleanly: compare before/after instead. */
  method: 'A/B test' | 'Before/after';
}

export interface MarketReport {
  code: string;
  name: string;
  summary: string;
  primary: boolean;
  /** No researched playbook for this country: payments/practices are general (labelled). */
  generic: boolean;
  /** Merchant-reported share of sales/traffic in percent (null when not given). */
  share: number | null;
  currency: string | null;
  localization: MarketLocalization;
  payments: PaymentCheck[];
  improvements: MarketAction[];
  abTests: MarketAbTest[];
  /** Market practices that tend to grow sales there (labelled as practices, not findings). */
  salesPlays: MarketTactic[];
}

/** One fix, ranked by how much of the business it reaches (shares of the markets it helps). */
export interface FocusItem {
  title: string;
  detail: string;
  /** Sum of the shares of the markets this fix helps (percent of sales reached). */
  reach: number;
  markets: Array<{ code: string; name: string; share: number }>;
  priority: 'high' | 'medium';
}

export interface MultiMarketInsights {
  /** Markets ordered by reported share (largest first), else main market first. */
  markets: MarketReport[];
  /** True when the merchant told us each market's share (advice is then ranked by it). */
  sharesReported: boolean;
  /** Share of sales outside the listed markets (100 − sum), when shares were given. */
  otherShare: number | null;
  /** Cross-market action list ranked by reach × priority; empty without shares. */
  focus: FocusItem[];
  /** Payment methods visibly offered anywhere on the store. */
  detectedPayments: string[];
  /** Countries the store declares localized storefronts for (from hreflang), as codes. */
  localizedMarkets: string[];
  /** Where the storefront was captured from (prices/payments may differ elsewhere). */
  capturedFrom: string;
}

export interface FailingFinding {
  checkId: string;
  title: string;
}

/** Store checks whose fixes matter for every market a store sells to. */
const MARKET_RELEVANT_CHECKS = new Set([
  'pdp.express_payments',
  'cart.express_checkout',
  'pdp.delivery_estimate',
  'pdp.shipping_returns_near_atc',
  'global.policies_linked',
  'pdp.price_clarity',
  'aov.free_shipping_threshold',
  'cart.free_shipping_bar',
]);

/** Parse `<link rel="alternate" hreflang="xx-YY">` declarations from page HTML. */
export function hreflangTags(html: string): string[] {
  const out = new Set<string>();
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/rel=["']?alternate/i.test(tag)) continue;
    const m = /hreflang=["']?([a-z]{2,3}(?:-[a-z0-9]{2,4})?)/i.exec(tag);
    if (m?.[1] && m[1].toLowerCase() !== 'x-default') out.add(m[1].toLowerCase());
  }
  return [...out];
}

/** Country codes offered in a storefront country/region selector. */
export function selectorCountries(html: string): string[] {
  if (!/country_code|localization|country\/region|select (your )?country/i.test(html)) return [];
  const out = new Set<string>();
  // Shopify themes: <option value="GB"> inside the localization form, or data-value="GB".
  for (const m of html.matchAll(
    /(?:name=["']country_code["'][^>]*value|data-value|data-country(?:-code)?|value)=["']([A-Z]{2})["']/g,
  )) {
    if (m[1]) out.add(m[1]);
  }
  return [...out];
}

function localizationFor(
  code: string,
  hreflang: string[],
  selector: string[],
  storeCurrency: string | null,
): MarketLocalization {
  const region = code === 'GB' ? ['gb', 'uk'] : [code.toLowerCase()];
  const currency = MARKET_CURRENCY[code] ?? COUNTRY_BY_CODE[code]?.currency ?? null;
  const localCurrencyShown = Boolean(currency && storeCurrency && currency === storeCurrency);
  const exact = hreflang.find((h) => region.includes(h.split('-')[1] ?? ''));
  if (exact) {
    return {
      status: 'dedicated',
      evidence: `The store declares a ${exact} version (hreflang), i.e. a dedicated storefront for this country.`,
      localCurrencyShown,
    };
  }
  if (selector.includes(code) || (code === 'GB' && selector.includes('UK'))) {
    return {
      status: 'selector',
      evidence:
        'The country selector lists this country, but no dedicated country version (hreflang) was found.',
      localCurrencyShown,
    };
  }
  const langOnly = hreflang.filter((h) => !h.includes('-'));
  const langs = MARKET_LANGUAGES[code] ?? [];
  const languageVersion = langOnly.find((l) => langs.includes(l) && l !== 'en');
  return {
    status: 'none',
    evidence: languageVersion
      ? `Only a ${languageVersion} language version was found, not one set up for this country.`
      : 'No country version or country selector entry was found for this market.',
    localCurrencyShown,
  };
}

function improvementsFor(
  report: Omit<MarketReport, 'improvements' | 'abTests'>,
  failing: FailingFinding[],
): MarketAction[] {
  const out: MarketAction[] = [];
  if (!report.primary && report.localization.status === 'none') {
    out.push({
      title: `Set up ${/^[AEIOU]/i.test(report.name) ? 'an' : 'a'} ${report.name} storefront`,
      detail: `Add ${report.name} as a market (Shopify: Settings → Markets) so shoppers there get ${report.currency ?? 'local'} prices, local delivery options and, where relevant, their language.`,
      priority: 'high',
      source: 'observed',
    });
  }
  if (report.primary && report.currency && !report.localization.localCurrencyShown) {
    out.push({
      title: `Show prices in ${report.currency}`,
      detail: `Prices were not shown in ${report.currency} when we captured the store. Your main market should see its own currency, with taxes and duties handled the way local shoppers expect.`,
      priority: 'high',
      source: 'observed',
    });
  }
  const missing = report.payments.filter((p) => !p.seen);
  missing.slice(0, 3).forEach((p, i) => {
    out.push({
      title: `Offer ${p.name}`,
      detail: p.why,
      priority: i === 0 ? 'high' : 'medium',
      source: 'observed',
    });
  });
  for (const f of failing.filter((x) => MARKET_RELEVANT_CHECKS.has(x.checkId)).slice(0, 3)) {
    out.push({
      title: f.title,
      detail: `A store-wide issue from your audit that also affects ${report.name} shoppers.`,
      priority: 'medium',
      source: 'audit',
    });
  }
  return out;
}

const BNPL = /klarna|afterpay|clearpay|affirm|zip|tabby|atome|installment|pay later|paiement/i;

function abTestsFor(report: Omit<MarketReport, 'improvements' | 'abTests'>): MarketAbTest[] {
  const audience = `Visitors from ${report.name}`;
  const tests: MarketAbTest[] = [];
  if (report.localization.status !== 'dedicated' && report.currency) {
    tests.push({
      name: `Local-currency prices for ${report.name}`,
      hypothesis: `${report.name} shoppers buy more when prices are shown in ${report.currency} with no surprise duties or taxes at checkout.`,
      change: `Show ${report.currency} prices (duties and taxes included where that is the local norm) instead of the current prices.`,
      metric: 'Checkout completion rate and conversion rate',
      audience,
      method: 'A/B test',
    });
  }
  const bnpl = report.payments.find((p) => !p.seen && BNPL.test(p.name));
  if (bnpl) {
    tests.push({
      name: `${bnpl.name} messaging on product pages`,
      hypothesis: `Showing “pay in instalments with ${bnpl.name}” under the price lowers the perceived cost for ${report.name} shoppers.`,
      change: `Add ${bnpl.name} on-site messaging below the price on product pages (and enable it at checkout).`,
      metric: 'Product-page add-to-cart rate and average order value',
      audience,
      method: 'A/B test',
    });
  }
  const wallet = report.payments.find((p) => !p.seen && !BNPL.test(p.name));
  if (wallet) {
    tests.push({
      name: `Add ${wallet.name} at checkout`,
      hypothesis: `Offering ${wallet.name}, which ${report.name} shoppers expect, reduces checkout drop-off.`,
      change: `Enable ${wallet.name} and show its logo near the buy buttons.`,
      metric: 'Checkout completion rate for this country (compare 2–4 weeks before and after)',
      audience,
      method: 'Before/after',
    });
  }
  tests.push({
    name: `Delivery promise for ${report.name}`,
    hypothesis: `A concrete, local delivery promise (“Delivered to ${report.name} in 3–5 days”) converts better than a generic shipping line.`,
    change: `Show a ${report.name}-specific delivery estimate and returns note near the add-to-cart button.`,
    metric: 'Add-to-cart rate and conversion rate',
    audience,
    method: 'A/B test',
  });
  return tests.slice(0, 4);
}

export interface MultiMarketInput {
  /** Market codes, main market first (duplicates and unknown codes are dropped). */
  markets: string[];
  /** Page HTML/text/script URLs (searched for payment methods and localization). */
  haystack: string;
  /** Raw HTML of captured pages (for hreflang and the country selector). */
  html: string;
  country?: string | null;
  currency?: string | null;
  locale?: string | null;
  /** Failing store checks (id + title), to point out issues that affect every market. */
  failing?: FailingFinding[];
  /** Merchant-reported share per market in percent (e.g. { US: 65, GB: 20 }). */
  shares?: Record<string, number> | null;
}

const PRIORITY_WEIGHT = { high: 1, medium: 0.5 } as const;

/** Merge the same fix across markets and rank by reach (share of sales) × priority. */
function buildFocus(markets: MarketReport[]): FocusItem[] {
  const byTitle = new Map<string, FocusItem & { score: number }>();
  for (const m of markets) {
    if (m.share === null || m.share <= 0) continue;
    for (const a of m.improvements) {
      // Per-market wording ("Set up a Canada storefront") stays separate; generic fixes merge.
      const key = a.title;
      const entry = byTitle.get(key) ?? {
        title: a.title,
        // Audit findings are store-wide: don't name one country in the merged line.
        detail:
          a.source === 'audit'
            ? 'A store-wide issue from your audit; fixing it helps shoppers in every country.'
            : a.detail,
        reach: 0,
        markets: [],
        priority: a.priority,
        score: 0,
      };
      entry.reach += m.share;
      entry.markets.push({ code: m.code, name: m.name, share: m.share });
      entry.score += m.share * PRIORITY_WEIGHT[a.priority];
      if (a.priority === 'high') entry.priority = 'high';
      byTitle.set(key, entry);
    }
  }
  return [...byTitle.values()]
    .sort((a, b) => b.score - a.score || b.reach - a.reach)
    .slice(0, 8)
    .map(({ score: _score, ...item }) => ({ ...item, reach: Math.round(item.reach * 10) / 10 }));
}

export function buildMultiMarketInsights(input: MultiMarketInput): MultiMarketInsights {
  const codes = [
    ...new Set(input.markets.map((m) => m.toUpperCase()).filter((m) => playbookFor(m) !== null)),
  ].slice(0, MAX_MARKETS);
  const hreflang = hreflangTags(input.html);
  const selector = selectorCountries(input.html);
  const storeCurrency = input.currency?.toUpperCase() ?? null;
  const base = buildMarketInsights({ haystack: input.haystack });

  const shares = Object.fromEntries(
    Object.entries(input.shares ?? {}).map(([k, v]) => [k.toUpperCase(), v]),
  );
  const sharesReported = codes.some((c) => (shares[c] ?? 0) > 0);

  const unsorted = codes.map((code, i): MarketReport => {
    const playbook = playbookFor(code) as MarketPlaybook;
    const single = buildMarketInsights({ targetMarket: code, haystack: input.haystack });
    const partial = {
      code,
      name: playbook.name,
      summary: playbook.summary,
      primary: i === 0,
      generic: playbook.generic === true,
      share: sharesReported ? (shares[code] ?? 0) : null,
      currency: MARKET_CURRENCY[code] ?? COUNTRY_BY_CODE[code]?.currency ?? null,
      localization: localizationFor(code, hreflang, selector, storeCurrency),
      payments: single.payments,
      salesPlays: playbook.tactics,
    };
    return {
      ...partial,
      improvements: improvementsFor(partial, input.failing ?? []),
      abTests: abTestsFor(partial),
    };
  });
  // Biggest market first when the merchant told us the split (stable for ties).
  const markets = sharesReported
    ? [...unsorted].sort((a, b) => (b.share ?? 0) - (a.share ?? 0))
    : unsorted;
  const total = markets.reduce((sum, m) => sum + (m.share ?? 0), 0);

  const localizedMarkets = [
    ...new Set(
      hreflang
        .map((h) => h.split('-')[1]?.toUpperCase())
        .filter((c): c is string => Boolean(c))
        .map((c) => (c === 'UK' ? 'GB' : c)),
    ),
  ];

  return {
    markets,
    sharesReported,
    otherShare: sharesReported ? Math.max(0, Math.round((100 - total) * 10) / 10) : null,
    focus: sharesReported ? buildFocus(markets) : [],
    detectedPayments: base.detectedPayments,
    localizedMarkets,
    capturedFrom: 'United States',
  };
}
