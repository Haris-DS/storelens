/**
 * Country / market CRO playbooks.
 *
 * Shoppers in different countries pay, trust and expect delivery differently, so the same
 * store converts differently per market. This module:
 *  1. infers the store's primary market from storefront evidence (Shopify country, locale,
 *     currency) and whether it sells cross-border;
 *  2. checks which locally preferred payment methods the store visibly offers (payment icons,
 *     scripts, page text — Shopify renders icons with ids like `pi-klarna`);
 *  3. returns that market's established conversion practices.
 *
 * The practices are general market knowledge, not facts about this store — the UI labels them
 * "market best practice". Payment detection is evidence: "not seen" means not visible on the
 * captured pages (it may still appear at checkout).
 */
import { COUNTRIES, COUNTRY_BY_CODE } from './countries';

export interface PaymentMethodSpec {
  key: string;
  name: string;
  /** Matched against page HTML, script URLs and text. */
  patterns: RegExp[];
  why: string;
}

export interface MarketTactic {
  title: string;
  detail: string;
}

export interface MarketPlaybook {
  code: string;
  name: string;
  /** Short characterization shown under the market name. */
  summary: string;
  payments: PaymentMethodSpec[];
  tactics: MarketTactic[];
  /**
   * True for countries without a researched playbook: the payments and tactics are general
   * international practice, and the report says so.
   */
  generic?: boolean;
}

// Shared payment specs ------------------------------------------------------------------------

const P = {
  shopPay: {
    key: 'shop_pay',
    name: 'Shop Pay',
    patterns: [/pi-shopify_pay/i, /shop[\s_-]?pay/i],
    why: 'One-tap checkout for returning Shopify shoppers; usually the highest-converting option on Shopify stores.',
  },
  applePay: {
    key: 'apple_pay',
    name: 'Apple Pay',
    patterns: [/pi-apple_pay/i, /apple[\s_-]?pay/i],
    why: 'Removes card entry on iPhone — most mobile traffic in this market.',
  },
  googlePay: {
    key: 'google_pay',
    name: 'Google Pay',
    patterns: [/pi-google_pay/i, /google[\s_-]?pay/i],
    why: 'One-tap payment for Android shoppers.',
  },
  paypal: {
    key: 'paypal',
    name: 'PayPal',
    patterns: [/pi-paypal/i, /paypal/i],
    why: 'Widely trusted; buyers who do not want to enter card details at a new store.',
  },
  klarna: {
    key: 'klarna',
    name: 'Klarna',
    patterns: [/pi-klarna/i, /klarna/i],
    why: 'Buy-now-pay-later / pay-by-invoice — a habitual way to pay in this market.',
  },
  afterpay: {
    key: 'afterpay',
    name: 'Afterpay / Clearpay',
    patterns: [/pi-afterpay/i, /afterpay/i, /clearpay/i],
    why: 'Instalments are a mainstream payment habit here, especially for 18–34.',
  },
  affirm: {
    key: 'affirm',
    name: 'Affirm',
    patterns: [/affirm\.com/i, /pi-affirm/i, /\bAffirm\b(?! (?:that|your|the))/],
    why: 'Instalments for higher-ticket purchases.',
  },
  ideal: {
    key: 'ideal',
    name: 'iDEAL',
    patterns: [/pi-ideal/i, /\biDEAL\b/],
    why: 'The dominant online payment method in the Netherlands — missing it costs Dutch checkouts.',
  },
  bancontact: {
    key: 'bancontact',
    name: 'Bancontact',
    patterns: [/pi-bancontact/i, /bancontact/i],
    why: 'The main domestic card scheme in Belgium.',
  },
  sepa: {
    key: 'sepa',
    name: 'SEPA Direct Debit',
    patterns: [/\bSEPA\b/, /pi-sepa/i],
    why: 'Bank debit is a common, trusted way to pay in German-speaking markets.',
  },
  cb: {
    key: 'cartes_bancaires',
    name: 'Cartes Bancaires',
    patterns: [/cartes?[\s_-]?bancaires?/i, /pi-cartes_bancaires/i],
    why: 'The French domestic card network most cards run on.',
  },
  installmentsFr: {
    key: 'alma',
    name: 'Alma / Oney (paiement en 3x/4x)',
    patterns: [/getalma|alma\.eu/i, /\bOney\b/, /paiement en [34]/i],
    why: '“Pay in 3/4” is a familiar option for French shoppers on mid/high tickets.',
  },
  bizum: {
    key: 'bizum',
    name: 'Bizum',
    patterns: [/bizum/i],
    why: 'Spain’s mobile payment network.',
  },
  satispay: {
    key: 'satispay',
    name: 'Satispay / Scalapay',
    patterns: [/satispay/i, /scalapay/i],
    why: 'Popular mobile payment and instalment options in Italy.',
  },
  swish: {
    key: 'swish',
    name: 'Swish',
    patterns: [/pi-swish/i, /\bSwish\b/],
    why: 'Sweden’s mobile payment standard.',
  },
  mobilepay: {
    key: 'mobilepay',
    name: 'MobilePay / Vipps',
    patterns: [/mobilepay/i, /vipps/i],
    why: 'The mobile wallet most Danes, Finns and Norwegians pay with.',
  },
  zip: {
    key: 'zip',
    name: 'Zip',
    patterns: [/\bzip\s?pay\b/i, /zip\.co\b/i, /pi-zip/i],
    why: 'A widely used instalment option in Australia and New Zealand.',
  },
  cod: {
    key: 'cod',
    name: 'Cash on delivery',
    patterns: [/cash on delivery/i, /\bCOD\b/, /pay on delivery/i],
    why: 'Many shoppers here will not prepay a store they do not know; COD unlocks first orders.',
  },
  tabby: {
    key: 'tabby',
    name: 'Tabby / Tamara',
    patterns: [/tabby\.ai|pi-tabby|\bTabby\b/, /tamara\.co|\bTamara\b/],
    why: 'The leading buy-now-pay-later options in the Gulf.',
  },
  mada: {
    key: 'mada',
    name: 'Mada',
    patterns: [/pi-mada/i, /\bMada\b/],
    why: 'Saudi Arabia’s national debit network.',
  },
  walletsPk: {
    key: 'jazzcash',
    name: 'JazzCash / Easypaisa',
    patterns: [/jazz\s?cash/i, /easypaisa/i],
    why: 'Mobile wallets that let shoppers prepay without a card.',
  },
  upi: {
    key: 'upi',
    name: 'UPI',
    patterns: [/\bUPI\b/, /razorpay/i, /paytm/i, /phonepe/i],
    why: 'India’s instant bank payment rail — the default for prepaid orders.',
  },
  paynow: {
    key: 'paynow',
    name: 'PayNow / GrabPay',
    patterns: [/\bPayNow\b/, /grabpay/i],
    why: 'Common local payment options in Singapore.',
  },
  atome: {
    key: 'atome',
    name: 'Atome',
    patterns: [/atome\.(?:sg|my|ph|id)/i, /pi-atome/i, /\bAtome\b/],
    why: 'A popular buy-now-pay-later option in Southeast Asia.',
  },
  konbini: {
    key: 'konbini',
    name: 'Konbini payment',
    patterns: [/konbini/i, /コンビニ/],
    why: 'Paying at a convenience store is a common alternative to cards in Japan.',
  },
} satisfies Record<string, PaymentMethodSpec>;

const EU_RIGHTS: MarketTactic = {
  title: 'State the 14-day right of withdrawal',
  detail:
    'EU shoppers have a legal 14-day cancellation right; stating it (and a generous returns window) near the price removes risk at the decision moment.',
};

// Playbooks -----------------------------------------------------------------------------------

export const MARKET_PLAYBOOKS: Record<string, MarketPlaybook> = {
  US: {
    code: 'US',
    name: 'United States',
    summary:
      'Card- and wallet-first, high review literacy, strong expectation of free shipping and easy returns.',
    payments: [P.shopPay, P.applePay, P.paypal, P.afterpay, P.affirm],
    tactics: [
      {
        title: 'Lead with a free-shipping threshold',
        detail:
          'US shoppers expect free shipping; set it at ~1.2–1.3× your AOV and show it in the announcement bar, on the product page and as a progress bar in the cart.',
      },
      {
        title: 'Explain sales tax up front',
        detail:
          'Prices are shown before tax; a short “Taxes calculated at checkout” line avoids surprise at the last step.',
      },
      {
        title: 'Show review volume and photos',
        detail:
          'Star count and customer photos near the title carry heavy weight; ask for photo reviews in post-purchase emails.',
      },
      {
        title: 'Give a delivery date, not a range',
        detail:
          '“Arrives by Thu, Dec 4” converts better than “3–7 business days”; add order-by cut-offs before holidays.',
      },
      {
        title: 'Plan for peak season',
        detail:
          'Black Friday/Cyber Monday and pre-Christmas drive a large share of annual revenue; prepare offers, shipping cut-offs and inventory messaging.',
      },
    ],
  },
  GB: {
    code: 'GB',
    name: 'United Kingdom',
    summary:
      'Wallets, PayPal and pay-later are mainstream; next-day delivery and review platforms shape trust.',
    payments: [P.applePay, P.paypal, P.klarna, P.afterpay, P.googlePay],
    tactics: [
      {
        title: 'Show prices including VAT',
        detail: 'UK consumers expect VAT-inclusive prices; anything else reads as a hidden cost.',
      },
      {
        title: 'Offer and promote fast delivery',
        detail:
          'Next-day and named-day delivery are common expectations; show the cut-off time (“Order within 3h for next-day”).',
      },
      {
        title: 'Use an independent review platform',
        detail:
          'Trustpilot/Feefo/Reviews.io ratings are widely recognized trust signals for UK shoppers; show the score near the button and in the footer.',
      },
      {
        title: 'Make returns clear and easy',
        detail:
          'State the window (UK consumers have 14 days to cancel by law) and whether returns are free; a prepaid returns label lowers purchase anxiety.',
      },
    ],
  },
  DE: {
    code: 'DE',
    name: 'Germany',
    summary:
      'Cautious, detail-oriented shoppers: pay-by-invoice and PayPal, trust seals, free returns and full legal transparency.',
    payments: [P.paypal, P.klarna, P.sepa, P.applePay],
    tactics: [
      {
        title: 'Offer pay-by-invoice (Rechnung)',
        detail:
          'Paying after delivery via Klarna is a long-standing habit and reduces the risk of ordering from an unknown shop.',
      },
      {
        title: 'Show a recognized trust seal',
        detail:
          'Trusted Shops (or similar) seals with buyer protection are widely recognized; place one near the button and in checkout.',
      },
      {
        title: 'Be legally complete',
        detail:
          'Show “inkl. MwSt., zzgl. Versand” next to prices, a reachable Impressum and clear terms — missing details erode trust quickly.',
      },
      {
        title: 'Promote free returns',
        detail:
          'Free, simple returns are a strong expectation, especially in fashion; say so near the price.',
      },
      {
        title: 'Localize fully',
        detail:
          'German-language product pages, sizing in EU sizes and German customer service beat translated-by-plugin copy.',
      },
      EU_RIGHTS,
    ],
  },
  NL: {
    code: 'NL',
    name: 'Netherlands',
    summary: 'iDEAL dominates payments; fast delivery and local trust marks matter.',
    payments: [P.ideal, P.klarna, P.paypal, P.applePay],
    tactics: [
      {
        title: 'Offer iDEAL',
        detail: 'The default way Dutch shoppers pay online; without it many abandon at checkout.',
      },
      {
        title: 'Next-day delivery messaging',
        detail:
          'Fast delivery is standard in the Netherlands; show the cut-off and carrier (PostNL/DHL).',
      },
      {
        title: 'Show a local trust mark',
        detail: 'Thuiswinkel Waarborg (or a similar keurmerk) is a familiar trust signal.',
      },
      EU_RIGHTS,
    ],
  },
  BE: {
    code: 'BE',
    name: 'Belgium',
    summary: 'Bancontact for payments; bilingual (Dutch/French) audience.',
    payments: [P.bancontact, P.paypal, P.applePay, P.klarna],
    tactics: [
      {
        title: 'Offer Bancontact',
        detail: 'Belgium’s main domestic card network — expected at checkout.',
      },
      {
        title: 'Serve both languages',
        detail: 'Offer Dutch and French versions; language mismatch lowers trust.',
      },
      EU_RIGHTS,
    ],
  },
  FR: {
    code: 'FR',
    name: 'France',
    summary:
      'Cartes Bancaires, pay-in-3/4 and relay-point delivery; French-language content expected.',
    payments: [P.cb, P.paypal, P.applePay, P.installmentsFr],
    tactics: [
      {
        title: 'Offer “paiement en 3x/4x”',
        detail:
          'Splitting payments is familiar for mid/high-ticket orders; show it on the product page.',
      },
      {
        title: 'Offer relay-point delivery',
        detail:
          'Pick-up points (Mondial Relay, Colissimo points) are a popular, cheaper delivery choice.',
      },
      {
        title: 'Write in French',
        detail:
          'French-language product information and service are expected; machine-translated copy hurts trust.',
      },
      EU_RIGHTS,
    ],
  },
  ES: {
    code: 'ES',
    name: 'Spain',
    summary: 'Cards, PayPal and Bizum; delivery cost sensitivity.',
    payments: [P.paypal, P.bizum, P.applePay, P.klarna],
    tactics: [
      { title: 'Offer Bizum', detail: 'A widely used mobile payment option in Spain.' },
      {
        title: 'Be explicit about delivery costs',
        detail: 'Show shipping cost early; free-shipping thresholds work well.',
      },
      EU_RIGHTS,
    ],
  },
  IT: {
    code: 'IT',
    name: 'Italy',
    summary: 'PayPal is very popular; instalments and clear delivery estimates help.',
    payments: [P.paypal, P.satispay, P.applePay, P.klarna],
    tactics: [
      {
        title: 'Feature PayPal prominently',
        detail: 'PayPal is a preferred and trusted way to pay online in Italy.',
      },
      {
        title: 'Offer instalments',
        detail: 'Scalapay/Klarna “pay in 3” is familiar for fashion and beauty.',
      },
      EU_RIGHTS,
    ],
  },
  SE: {
    code: 'SE',
    name: 'Nordics (Sweden, Denmark, Norway, Finland)',
    summary:
      'Mobile wallets and invoice payments; high digital trust but strong expectation of local payment options.',
    payments: [P.klarna, P.swish, P.mobilepay, P.applePay],
    tactics: [
      {
        title: 'Offer the local wallet',
        detail: 'Swish (SE), MobilePay (DK/FI) and Vipps (NO) are everyday payment methods.',
      },
      {
        title: 'Price in local currency',
        detail: 'Show SEK/DKK/NOK rather than EUR to avoid conversion doubt.',
      },
      EU_RIGHTS,
    ],
  },
  IE: {
    code: 'IE',
    name: 'Ireland',
    summary: 'Card and wallet payments; shoppers wary of UK-shipped orders with customs charges.',
    payments: [P.applePay, P.paypal, P.klarna, P.googlePay],
    tactics: [
      {
        title: 'Say “no customs charges”',
        detail:
          'Post-Brexit, Irish shoppers fear surprise fees on UK-shipped goods; state duties-paid delivery if you ship from the UK.',
      },
      EU_RIGHTS,
    ],
  },
  CA: {
    code: 'CA',
    name: 'Canada',
    summary:
      'Shop Pay, PayPal and wallets; worried about duties and brokerage on cross-border orders.',
    payments: [P.shopPay, P.applePay, P.paypal, P.afterpay],
    tactics: [
      {
        title: 'Price in CAD and say “duties included”',
        detail:
          'Canadians often abandon over surprise duties/brokerage on US-shipped orders; price in CAD and state who pays duties.',
      },
      {
        title: 'Serve French for Quebec',
        detail: 'French-language content matters for Quebec shoppers.',
      },
      {
        title: 'Show realistic delivery times',
        detail: 'Long distances make delivery estimates by province valuable.',
      },
    ],
  },
  AU: {
    code: 'AU',
    name: 'Australia',
    summary:
      'Buy-now-pay-later is mainstream; GST-inclusive pricing and delivery-time clarity matter.',
    payments: [P.afterpay, P.zip, P.paypal, P.applePay, P.shopPay],
    tactics: [
      {
        title: 'Show Afterpay instalments on the product page',
        detail: '“4 payments of $17” near the price is a familiar nudge for Australian shoppers.',
      },
      {
        title: 'Prices including GST',
        detail: 'Australian consumers expect GST-inclusive prices.',
      },
      {
        title: 'Delivery estimates by state',
        detail: 'Shipping times vary a lot across the country; show estimates and express options.',
      },
    ],
  },
  NZ: {
    code: 'NZ',
    name: 'New Zealand',
    summary: 'Pay-later and wallets; GST-inclusive prices.',
    payments: [P.afterpay, P.zip, P.paypal, P.applePay],
    tactics: [
      { title: 'Show instalment options', detail: 'Afterpay and similar options are widely used.' },
      {
        title: 'Be clear about shipping from abroad',
        detail:
          'If you ship from overseas, state delivery times and whether GST/duties are included.',
      },
    ],
  },
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    summary:
      'Cash on delivery and pay-later are common; Arabic/English and WhatsApp support build trust.',
    payments: [P.cod, P.tabby, P.applePay],
    tactics: [
      {
        title: 'Offer cash on delivery (with prepaid incentives)',
        detail:
          'COD lowers first-order risk; a small prepaid discount moves repeat buyers to cards.',
      },
      { title: 'Offer Tabby/Tamara', detail: 'Pay-later is a familiar option in the Gulf.' },
      {
        title: 'Add WhatsApp support',
        detail: 'WhatsApp is a preferred channel for questions and order updates.',
      },
      {
        title: 'Offer Arabic (right-to-left)',
        detail: 'A proper Arabic version, not just translated text, widens the audience.',
      },
    ],
  },
  SA: {
    code: 'SA',
    name: 'Saudi Arabia',
    summary: 'Mada, cash on delivery and pay-later; Arabic-first shopping.',
    payments: [P.mada, P.cod, P.tabby, P.applePay],
    tactics: [
      {
        title: 'Offer Mada and Apple Pay',
        detail: 'Mada is the national debit network; Apple Pay is widely used.',
      },
      { title: 'Offer cash on delivery', detail: 'COD remains important for first purchases.' },
      {
        title: 'Arabic-first content',
        detail: 'Arabic product pages and RTL layout are expected.',
      },
    ],
  },
  PK: {
    code: 'PK',
    name: 'Pakistan',
    summary:
      'Cash-on-delivery-first market; trust is built through confirmation calls/WhatsApp and visible contact details.',
    payments: [P.cod, P.walletsPk],
    tactics: [
      {
        title: 'Make cash on delivery prominent',
        detail: 'Most first orders are COD; say so near the price.',
      },
      {
        title: 'Confirm COD orders on WhatsApp',
        detail: 'An automatic WhatsApp confirmation reduces fake orders and returns-to-origin.',
      },
      {
        title: 'Show a phone/WhatsApp number and city-wise delivery times',
        detail:
          'Visible contact details and “2–4 days in Lahore/Karachi” style estimates build trust.',
      },
      {
        title: 'Incentivize prepaid orders',
        detail:
          'A small discount or free shipping for JazzCash/Easypaisa/card payments improves cash flow and cuts refusals.',
      },
    ],
  },
  IN: {
    code: 'IN',
    name: 'India',
    summary: 'UPI and cash on delivery; price-sensitive, mobile-first shoppers.',
    payments: [P.upi, P.cod],
    tactics: [
      {
        title: 'Offer UPI and COD',
        detail: 'UPI is the default for prepaid orders; COD unlocks first-time buyers.',
      },
      { title: 'Nudge prepaid', detail: 'A small prepaid discount reduces COD refusals.' },
      {
        title: 'Show prices with taxes and delivery dates by PIN code',
        detail: 'A PIN-code delivery checker on the product page is a familiar reassurance.',
      },
    ],
  },
  SG: {
    code: 'SG',
    name: 'Singapore',
    summary: 'Wallets and pay-later; fast delivery expectations.',
    payments: [P.paynow, P.atome, P.applePay, P.paypal],
    tactics: [
      {
        title: 'Offer PayNow and a pay-later option',
        detail: 'Local payment rails and Atome-style instalments are familiar.',
      },
      {
        title: 'Promote fast local delivery',
        detail: 'Next-day delivery is a common expectation.',
      },
    ],
  },
  JP: {
    code: 'JP',
    name: 'Japan',
    summary: 'Detail-oriented shoppers; konbini payment and complete product information.',
    payments: [P.konbini, P.applePay, P.paypal],
    tactics: [
      {
        title: 'Offer konbini payment',
        detail: 'Paying at a convenience store is a common alternative to cards.',
      },
      {
        title: 'Provide exhaustive product detail',
        detail: 'Specifications, sizing and care information are expected on the page.',
      },
      { title: 'Japanese-language store', detail: 'A native Japanese experience is essential.' },
    ],
  },
};

const ALIASES: Record<string, string> = { DK: 'SE', NO: 'SE', FI: 'SE', UK: 'GB' };

const CURRENCY_MARKET: Record<string, string> = {
  USD: 'US',
  GBP: 'GB',
  CAD: 'CA',
  AUD: 'AU',
  NZD: 'NZ',
  AED: 'AE',
  SAR: 'SA',
  PKR: 'PK',
  INR: 'IN',
  SGD: 'SG',
  JPY: 'JP',
  SEK: 'SE',
  DKK: 'SE',
  NOK: 'SE',
};

const LOCALE_MARKET: Record<string, string> = {
  de: 'DE',
  nl: 'NL',
  fr: 'FR',
  es: 'ES',
  it: 'IT',
  sv: 'SE',
  da: 'SE',
  nb: 'SE',
  fi: 'SE',
  ja: 'JP',
  ar: 'AE',
  ur: 'PK',
  hi: 'IN',
};

export interface MarketSignals {
  /** Market the merchant chose when starting the audit (wins over inference). */
  targetMarket?: string | null;
  country?: string | null;
  currency?: string | null;
  locale?: string | null;
  /** Page HTML/text/script URLs to search for payment methods and cross-border hints. */
  haystack: string;
}

export interface PaymentCheck {
  key: string;
  name: string;
  why: string;
  seen: boolean;
}

export interface MarketInsights {
  market: MarketPlaybook | null;
  /** How the market was inferred, as evidence text. */
  basis: string | null;
  payments: PaymentCheck[];
  /** Payment methods visibly offered anywhere (all known methods). */
  detectedPayments: string[];
  crossBorder: { likely: boolean; evidence: string[]; tactics: MarketTactic[] };
}

const CROSS_BORDER_TACTICS: MarketTactic[] = [
  {
    title: 'Price in the shopper’s currency',
    detail:
      'Use Shopify Markets (or your platform’s equivalent) so international visitors see local currency and rounded prices.',
  },
  {
    title: 'Show duties and taxes up front',
    detail:
      'Duties-included (DDP) pricing or a clear “duties may apply” note prevents the most common cross-border abandonment reason: surprise fees.',
  },
  {
    title: 'Localize delivery promises',
    detail: 'Show delivery times and costs per destination instead of one domestic estimate.',
  },
  {
    title: 'Add each market’s preferred payment method',
    detail:
      'The method shoppers expect differs by country (e.g. iDEAL in the Netherlands, Klarna invoice in Germany).',
  },
];

const GENERIC_TACTICS: MarketTactic[] = [
  ...CROSS_BORDER_TACTICS,
  {
    title: 'Translate the pages that sell',
    detail:
      'If shoppers there use another language, translate product pages, the cart and policies first (Shopify: Translate & Adapt, free).',
  },
];

/**
 * The playbook for any country: a researched one when we have it (Nordic countries share the
 * Nordics playbook under their own name), otherwise general international practice, marked
 * `generic` so the report labels it. Null for unknown codes.
 */
export function playbookFor(code: string | null | undefined): MarketPlaybook | null {
  const c = code?.toUpperCase();
  if (!c) return null;
  const direct = MARKET_PLAYBOOKS[c];
  if (direct) return direct;
  const country = COUNTRY_BY_CODE[c];
  const alias = ALIASES[c];
  const aliased = alias ? MARKET_PLAYBOOKS[alias] : undefined;
  if (aliased) return { ...aliased, code: c, name: country?.name ?? aliased.name };
  if (!country) return null;
  return {
    code: c,
    name: country.name,
    summary:
      'No country-specific playbook yet: the checks below use general international e-commerce practice. Ask us for a detailed review of this market.',
    payments: [P.paypal, P.applePay, P.googlePay],
    tactics: GENERIC_TACTICS,
    generic: true,
  };
}

/** Infer the primary market: Shopify country > locale region > language > currency. */
export function inferMarket(
  s: Pick<MarketSignals, 'country' | 'currency' | 'locale'>,
): { code: string; basis: string } | null {
  const c = s.country?.toUpperCase();
  if (c) {
    const code = ALIASES[c] ?? c;
    if (MARKET_PLAYBOOKS[code]) return { code, basis: `Storefront country is set to ${c}` };
  }
  const [lang, region] = (s.locale ?? '').toLowerCase().split(/[-_]/);
  if (region) {
    const code = ALIASES[region.toUpperCase()] ?? region.toUpperCase();
    if (MARKET_PLAYBOOKS[code]) return { code, basis: `Store language is ${s.locale}` };
  }
  const cur = s.currency?.toUpperCase();
  if (cur && CURRENCY_MARKET[cur])
    return { code: CURRENCY_MARKET[cur] as string, basis: `Prices are in ${cur}` };
  if (lang && LOCALE_MARKET[lang])
    return { code: LOCALE_MARKET[lang] as string, basis: `Store language is ${s.locale}` };
  if (cur === 'EUR') return null; // the euro alone does not identify a country
  return null;
}

const ALL_PAYMENTS: PaymentMethodSpec[] = Object.values(P);

export function buildMarketInsights(s: MarketSignals): MarketInsights {
  const hay = s.haystack;
  const seen = (p: PaymentMethodSpec) => p.patterns.some((re) => re.test(hay));
  const chosen = s.targetMarket ? playbookFor(s.targetMarket) : null;
  const inferred = chosen
    ? { code: chosen.code, basis: `You chose ${chosen.name} as your target market` }
    : inferMarket(s);
  const market = chosen ?? (inferred ? (MARKET_PLAYBOOKS[inferred.code] ?? null) : null);

  const evidence: string[] = [];
  if (
    /(ships?|shipping|deliver(y|ies)?)\s+(worldwide|internationally|to over \d+ countries)/i.test(
      hay,
    ) ||
    /international shipping/i.test(hay)
  )
    evidence.push('Shipping copy mentions international delivery');
  if (/country\/region|change currency|select (your )?(country|currency)/i.test(hay))
    evidence.push('A country/currency selector is present');

  return {
    market,
    basis: inferred?.basis ?? null,
    payments: market
      ? market.payments.map((p) => ({ key: p.key, name: p.name, why: p.why, seen: seen(p) }))
      : [],
    detectedPayments: ALL_PAYMENTS.filter(seen).map((p) => p.name),
    crossBorder: {
      likely: evidence.length > 0,
      evidence,
      tactics: evidence.length > 0 ? CROSS_BORDER_TACTICS : [],
    },
  };
}

/** Target-market picker for the audit form, grouped by region (codes are MARKET_PLAYBOOKS keys). */
export const MARKET_REGIONS: Array<{
  region: string;
  markets: Array<{ code: string; name: string }>;
}> = [
  { region: 'North America', codes: ['US', 'CA'] },
  { region: 'Europe', codes: ['GB', 'IE', 'DE', 'NL', 'BE', 'FR', 'ES', 'IT', 'SE'] },
  { region: 'Middle East', codes: ['AE', 'SA'] },
  { region: 'South Asia', codes: ['PK', 'IN'] },
  { region: 'Asia-Pacific', codes: ['SG', 'JP', 'AU', 'NZ'] },
].map(({ region, codes }) => ({
  region,
  markets: codes
    .map((code) => MARKET_PLAYBOOKS[code])
    .filter((p): p is MarketPlaybook => Boolean(p))
    .map((p) => ({ code: p.code, name: p.name })),
}));

/** Every selectable market: all countries (researched playbooks or general practice). */
export const MARKET_CODES: string[] = COUNTRIES.map((c) => c.code);

/** Popular markets with researched playbooks, for the top of pickers. */
export const POPULAR_MARKET_CODES: string[] = MARKET_REGIONS.flatMap((r) =>
  r.markets.map((m) => m.code),
);

/** All countries for pickers, A–Z, with a flag for those that have a researched playbook. */
export const ALL_MARKETS: Array<{ code: string; name: string; researched: boolean }> =
  COUNTRIES.map((c) => ({
    code: c.code,
    name: c.name,
    researched: Boolean(
      MARKET_PLAYBOOKS[c.code] || (ALIASES[c.code] && MARKET_PLAYBOOKS[ALIASES[c.code] as string]),
    ),
  }));

export function regionOf(code: string | null | undefined): string | null {
  if (!code) return null;
  return MARKET_REGIONS.find((r) => r.markets.some((m) => m.code === code))?.region ?? null;
}
