/**
 * Audience & demographic HYPOTHESES from a public store crawl (CCRO report §3).
 *
 * A URL alone cannot establish who actually visits or buys. This module never outputs visitor
 * percentages. It separates:
 *  - observed facts      — read directly from the store (currency, language, prices, apps…);
 *  - hypotheses          — evidence-based inferences, each with a confidence level and the
 *                          evidence behind it;
 *  - unknowns            — what needs GA4 / Shopify analytics / customer research.
 * Every rule is deterministic and cites the text or data that triggered it.
 */

import { formatMoney } from '@storelens/shared';

export type Confidence = 'low' | 'medium' | 'high';

export interface AudienceSignals {
  /** Store domain, for wording only. */
  domain: string;
  platform: string;
  /** ISO currency from the storefront (Shopify meta, product JSON or cart). */
  currency?: string | null;
  /**
   * Show prices in US dollars (ADR-017): units of `currency` per dollar and the note naming the
   * rate. Without it, prices keep their exact value and ISO code (never a foreign sign).
   */
  usd?: { unitsPerUsd: number; note: string } | null;
  /** Shopify storefront country (ISO-3166 alpha-2), when exposed. */
  country?: string | null;
  /** Storefront locale / <html lang>. */
  locale?: string | null;
  /** Page titles, headings and visible text from home/collection/product (already truncated). */
  texts: string[];
  /** Audited product(s): price in major units, compare-at, type, vendor, title. */
  products: Array<{
    title: string;
    price: number | null;
    compareAtPrice: number | null;
    productType?: string | null;
    vendor?: string | null;
  }>;
  /** Detected third-party apps (names) from the platform detection step. */
  apps: string[];
}

export interface AudienceStatement {
  key: string;
  dimension: string;
  statement: string;
  confidence: Confidence;
  evidence: string[];
  /** Concrete changes that serve this audience (what to do on the store). */
  actions?: string[];
}

export interface AudienceProfile {
  observed: Array<{ label: string; value: string }>;
  hypotheses: AudienceStatement[];
  unknowns: string[];
  /** One-line summary of the most likely core customer, or null when evidence is too thin. */
  summary: string | null;
}

// ---------------------------------------------------------------------------------------------
// Helpers

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  DE: 'Germany',
  FR: 'France',
  NL: 'Netherlands',
  ES: 'Spain',
  IT: 'Italy',
  SE: 'Sweden',
  DK: 'Denmark',
  NO: 'Norway',
  IE: 'Ireland',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  IN: 'India',
  PK: 'Pakistan',
  SG: 'Singapore',
  JP: 'Japan',
};

const CURRENCY_REGION: Record<string, string> = {
  USD: 'the United States',
  GBP: 'the United Kingdom',
  EUR: 'the Eurozone',
  CAD: 'Canada',
  AUD: 'Australia',
  NZD: 'New Zealand',
  AED: 'the UAE',
  SAR: 'Saudi Arabia',
  INR: 'India',
  PKR: 'Pakistan',
  SGD: 'Singapore',
  JPY: 'Japan',
  SEK: 'Sweden',
  DKK: 'Denmark',
  NOK: 'Norway',
  CHF: 'Switzerland',
};

/** Count whole-word (Unicode-aware) matches of any term across texts. */
function countTerms(texts: string[], terms: string[]): { count: number; hits: string[] } {
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(${terms.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  );
  const hits = new Map<string, number>();
  let count = 0;
  for (const t of texts) {
    for (const m of t.matchAll(re)) {
      const w = (m[1] ?? '').toLowerCase();
      hits.set(w, (hits.get(w) ?? 0) + 1);
      count += 1;
    }
  }
  const top = [...hits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return { count, hits: top.map(([w, n]) => `“${w}” ×${n}`) };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function money(n: number, s: Pick<AudienceSignals, 'currency' | 'usd'>): string {
  const currency = (s.currency ?? 'USD').toUpperCase();
  if (currency !== 'USD' && s.usd) {
    const usd = n / s.usd.unitsPerUsd;
    return `≈ ${formatMoney(usd, 'USD', { maximumFractionDigits: usd >= 100 ? 0 : 2 })}`;
  }
  return formatMoney(n, currency, { maximumFractionDigits: n >= 100 ? 0 : 2 });
}

function hasApp(apps: string[], re: RegExp): string | null {
  return apps.find((a) => re.test(a)) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Rules

function geography(s: AudienceSignals): AudienceStatement | null {
  const evidence: string[] = [];
  const country = s.country?.toUpperCase();
  const lang = s.locale?.split(/[-_]/)[0]?.toLowerCase();
  if (country) evidence.push(`Storefront country set to ${COUNTRY_NAMES[country] ?? country}`);
  if (s.currency) evidence.push(`Prices shown in ${s.currency}`);
  if (s.locale) evidence.push(`Store language: ${s.locale}`);
  const ships = countTerms(s.texts, [
    'worldwide shipping',
    'international shipping',
    'ships worldwide',
    'free uk delivery',
    'free us shipping',
    'nationwide delivery',
  ]);
  if (ships.count) evidence.push(`Shipping copy mentions ${ships.hits.join(', ')}`);
  if (evidence.length === 0) return null;

  const region = country
    ? (COUNTRY_NAMES[country] ?? country)
    : s.currency
      ? CURRENCY_REGION[s.currency.toUpperCase()]
      : undefined;
  if (!region) return null;
  const international = ships.hits.some((h) => /worldwide|international/.test(h));
  const strong = Boolean(
    country && s.currency && CURRENCY_REGION[s.currency.toUpperCase()] && lang,
  );
  return {
    key: 'geography',
    dimension: 'Geography',
    statement: international
      ? `Home market is most likely ${region}, with international orders accepted.`
      : `Customers are most likely concentrated in ${region}.`,
    confidence: strong ? 'medium' : 'low',
    evidence,
  };
}

function pricePositioning(s: AudienceSignals): AudienceStatement[] {
  const priced = s.products.filter(
    (p): p is typeof p & { price: number } => p.price != null && p.price > 0,
  );
  if (priced.length === 0) return [];
  const p = priced[0] as (typeof priced)[number];
  const price = p.price;
  const out: AudienceStatement[] = [];
  const band =
    price < 25 ? 'impulse' : price < 75 ? 'mid-market' : price < 200 ? 'considered' : 'premium';
  const tier: Record<typeof band, string> = {
    impulse:
      'Low-ticket, impulse-friendly price point: shoppers decide fast; friction and slow pages cost more than missing detail.',
    'mid-market':
      'Mid-market price point: shoppers compare options, so reviews, clear shipping costs and returns drive the decision.',
    considered:
      'Considered purchase: shoppers research before buying and need proof (detailed specs, reviews with photos, guarantees).',
    premium:
      'Premium price point: buyers are less price-sensitive but expect brand trust, rich media and reassurance before paying.',
  };
  out.push({
    key: 'price_band',
    dimension: 'Price positioning',
    statement: tier[band],
    confidence: 'medium',
    evidence: [`Audited product “${p.title}” costs ${money(price, s)}`],
  });

  const discount = p.compareAtPrice && p.compareAtPrice > price ? 1 - price / p.compareAtPrice : 0;
  const saleWords = countTerms(s.texts, [
    'sale',
    'off',
    'discount',
    'deal',
    'clearance',
    'save',
    'coupon',
    'promo',
  ]);
  const bnpl = hasApp(s.apps, /klarna|afterpay|clearpay|affirm|sezzle|shop pay installments|zip/i);
  const evidence: string[] = [];
  if (discount >= 0.1)
    evidence.push(
      `Product shown at ${Math.round(discount * 100)}% off a ${money(p.compareAtPrice ?? 0, s)} compare-at price`,
    );
  if (saleWords.count >= 4)
    evidence.push(`Promotional language on key pages: ${saleWords.hits.join(', ')}`);
  if (bnpl) evidence.push(`Buy-now-pay-later app detected: ${bnpl}`);
  if (evidence.length >= 2 || (evidence.length === 1 && discount >= 0.25)) {
    out.push({
      key: 'price_sensitivity',
      dimension: 'Price sensitivity',
      statement:
        'The store sells on value and promotions, so its customers are likely price-sensitive: discount framing, bundles and payment flexibility matter.',
      confidence: evidence.length >= 3 ? 'medium' : 'low',
      evidence,
    });
  }
  return out;
}

function genderSkew(s: AudienceSignals): AudienceStatement | null {
  const women = countTerms(s.texts, [
    'women',
    "women's",
    'womens',
    'woman',
    'her',
    'she',
    'ladies',
    'female',
    'mum',
    'mom',
    'bridal',
    'maternity',
    'dresses',
    'lingerie',
  ]);
  const men = countTerms(s.texts, [
    'men',
    "men's",
    'mens',
    'man',
    'him',
    'he',
    'gentlemen',
    'male',
    'dad',
    'beard',
    'grooming',
  ]);
  const total = women.count + men.count;
  if (total < 4) return null;
  const share = women.count / total;
  if (share > 0.35 && share < 0.65) {
    return {
      key: 'gender',
      dimension: 'Gender focus',
      statement: 'Merchandising addresses both women and men; no clear gender skew from the copy.',
      confidence: 'low',
      evidence: [`Women-oriented terms ${women.count}, men-oriented terms ${men.count}`],
    };
  }
  const female = share >= 0.65;
  return {
    key: 'gender',
    dimension: 'Gender focus',
    statement: `Copy and navigation are oriented mostly toward ${female ? 'women' : 'men'}; the core buyer is likely ${female ? 'female' : 'male'} (or buying for ${female ? 'women' : 'men'}).`,
    confidence: total >= 12 && (share >= 0.8 || share <= 0.2) ? 'medium' : 'low',
    evidence: [
      `${female ? 'Women' : 'Men'}-oriented terms: ${(female ? women : men).hits.join(', ')}`,
      `${female ? 'Men' : 'Women'}-oriented terms: ${(female ? men : women).count}`,
    ],
  };
}

function lifeStage(s: AudienceSignals): AudienceStatement | null {
  const kids = countTerms(s.texts, [
    'baby',
    'babies',
    'kids',
    'kid',
    'toddler',
    'newborn',
    'children',
    'child',
    'nursery',
    'school',
  ]);
  // "TikTok" alone is not counted: almost every store links its TikTok profile in the footer.
  const young = countTerms(s.texts, [
    'gen z',
    'student',
    'students',
    'festival',
    'y2k',
    'streetwear',
    'gaming',
  ]);
  const older = countTerms(s.texts, [
    'anti-aging',
    'anti-ageing',
    'menopause',
    'retirement',
    'grandparent',
    'grandparents',
    'mobility',
    'joint support',
    'over 50',
    'over 60',
  ]);
  const tiktokApp = hasApp(s.apps, /tiktok/i);
  if (kids.count >= 3)
    return {
      key: 'life_stage',
      dimension: 'Age / life stage',
      statement:
        'Products target children, so the buyer is most likely a parent or gift-giver (typically 25–44); safety, sizing and gifting reassurance matter.',
      confidence: kids.count >= 8 ? 'medium' : 'low',
      evidence: [`Child-related terms: ${kids.hits.join(', ')}`],
    };
  if (older.count >= 2)
    return {
      key: 'life_stage',
      dimension: 'Age / life stage',
      statement:
        'Copy addresses concerns common to customers over ~45; readability, phone/email support and clear guarantees matter.',
      confidence: 'low',
      evidence: [`Age-related terms: ${older.hits.join(', ')}`],
    };
  if (young.count >= 2 || (young.count >= 1 && tiktokApp))
    return {
      key: 'life_stage',
      dimension: 'Age / life stage',
      statement:
        'Positioning leans toward younger shoppers (roughly 18–34): mobile speed, social proof from creators and payment flexibility matter.',
      confidence: 'low',
      evidence: [
        ...(young.count ? [`Youth-oriented terms: ${young.hits.join(', ')}`] : []),
        ...(tiktokApp ? [`Social commerce app detected: ${tiktokApp}`] : []),
      ],
    };
  return null;
}

const INTEREST_RULES: Array<{ label: string; terms: string[] }> = [
  {
    label: 'Fashion & apparel',
    terms: [
      'dress',
      'dresses',
      'shirt',
      'shirts',
      'jeans',
      'jacket',
      'sneakers',
      'shoes',
      'apparel',
      'outfit',
      'hoodie',
      'tee',
      't-shirt',
    ],
  },
  {
    label: 'Beauty & skincare',
    terms: [
      'skincare',
      'serum',
      'moisturizer',
      'moisturiser',
      'cleanser',
      'makeup',
      'lipstick',
      'fragrance',
      'perfume',
      'spf',
    ],
  },
  {
    label: 'Health & wellness',
    terms: [
      'supplement',
      'supplements',
      'protein',
      'vitamins',
      'wellness',
      'collagen',
      'gut',
      'sleep',
      'organic',
    ],
  },
  {
    label: 'Fitness & outdoors',
    terms: [
      'gym',
      'workout',
      'training',
      'yoga',
      'running',
      'hiking',
      'camping',
      'outdoor',
      'cycling',
    ],
  },
  {
    label: 'Home & living',
    terms: [
      'home',
      'decor',
      'kitchen',
      'bedding',
      'candle',
      'candles',
      'furniture',
      'interior',
      'cookware',
    ],
  },
  {
    label: 'Jewellery & accessories',
    terms: [
      'jewelry',
      'jewellery',
      'necklace',
      'ring',
      'rings',
      'bracelet',
      'earrings',
      'watch',
      'watches',
      'handbag',
    ],
  },
  { label: 'Pets', terms: ['dog', 'dogs', 'cat', 'cats', 'pet', 'pets', 'puppy'] },
  {
    label: 'Tech & gadgets',
    terms: ['charger', 'wireless', 'bluetooth', 'headphones', 'gadget', 'phone case', 'usb'],
  },
];

function regionOf(s: AudienceSignals): string | undefined {
  const country = s.country?.toUpperCase();
  if (country) return COUNTRY_NAMES[country] ?? country;
  return s.currency ? CURRENCY_REGION[s.currency.toUpperCase()] : undefined;
}

function priceBandOf(
  s: AudienceSignals,
): 'impulse' | 'mid-market' | 'considered' | 'premium' | null {
  const price = s.products.find((p) => p.price != null && p.price > 0)?.price;
  if (price == null) return null;
  return price < 25
    ? 'impulse'
    : price < 75
      ? 'mid-market'
      : price < 200
        ? 'considered'
        : 'premium';
}

function interestMatches(s: AudienceSignals) {
  const productTexts = s.products.flatMap((p) => [p.title, p.productType ?? '', p.vendor ?? '']);
  return INTEREST_RULES.map((r) => ({
    ...r,
    page: countTerms(s.texts, r.terms),
    product: countTerms(productTexts, r.terms),
  }))
    .map((r) => ({ ...r, score: r.page.count + r.product.count * 5 }))
    .filter((r) => r.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
}

function interests(s: AudienceSignals): AudienceStatement | null {
  const scored = interestMatches(s);
  if (scored.length === 0) return null;
  const top = scored[0] as (typeof scored)[number];
  return {
    key: 'interests',
    dimension: 'Interests',
    statement: `Core interest: ${scored.map((r) => r.label.toLowerCase()).join(' and ')}.`,
    confidence:
      top.product.count > 0 && top.page.count >= 5 ? 'high' : top.score >= 8 ? 'medium' : 'low',
    evidence: scored.map(
      (r) =>
        `${r.label}: ${[...r.product.hits.map((h) => `product ${h}`), ...r.page.hits].slice(0, 4).join(', ')}`,
    ),
  };
}

function motivations(s: AudienceSignals): AudienceStatement[] {
  const out: AudienceStatement[] = [];
  const rules: Array<{
    key: string;
    label: string;
    terms: string[];
    statement: string;
    app?: RegExp;
  }> = [
    {
      key: 'gifting',
      label: 'Gifting',
      terms: [
        'gift',
        'gifts',
        'gifting',
        'gift card',
        'for her',
        'for him',
        'gift wrap',
        "valentine's",
        'christmas',
        'birthday',
      ],
      statement:
        'A meaningful share of purchases is likely gifts: gift wrapping, delivery-date promises and gift guides lift conversion and order value.',
    },
    {
      key: 'values',
      label: 'Values-driven buying',
      terms: [
        'sustainable',
        'sustainability',
        'eco-friendly',
        'eco',
        'recycled',
        'organic',
        'vegan',
        'cruelty-free',
        'ethically',
        'carbon neutral',
        'plastic-free',
      ],
      statement:
        'Values (sustainability, ethics) are part of the pitch, so buyers likely reward proof: certifications, materials and sourcing details.',
    },
    {
      key: 'replenishment',
      label: 'Replenishment / subscription',
      terms: [
        'subscribe',
        'subscription',
        'refill',
        'refills',
        'auto-ship',
        'monthly box',
        'subscribe & save',
        'subscribe and save',
      ],
      statement:
        'Products are bought repeatedly, so lifetime value depends on retention: subscriptions, refill reminders and post-purchase flows matter.',
      app: /recharge|skio|loop|seal subscriptions|appstle|bold subscriptions/i,
    },
    {
      key: 'problem_solution',
      label: 'Problem-solution buying',
      terms: [
        'relief',
        'pain',
        'acne',
        'hair loss',
        'struggle',
        'tired of',
        'clinically',
        'results',
        'before and after',
        'guarantee',
      ],
      statement:
        'Shoppers arrive with a problem to solve; outcome proof (results, before/after, guarantees) beats lifestyle imagery.',
    },
  ];
  for (const r of rules) {
    const hits = countTerms(s.texts, r.terms);
    const app = r.app ? hasApp(s.apps, r.app) : null;
    if (hits.count >= 3 || app) {
      out.push({
        key: r.key,
        dimension: `Motivation: ${r.label}`,
        statement: r.statement,
        confidence: hits.count >= 8 || (app && hits.count >= 2) ? 'medium' : 'low',
        evidence: [
          ...(hits.count ? [`Copy mentions ${hits.hits.join(', ')}`] : []),
          ...(app ? [`App detected: ${app}`] : []),
        ],
      });
    }
  }
  return out;
}

const UNKNOWNS = [
  'Actual visitor age and gender split — needs GA4 with Google signals enabled.',
  'Real geographic distribution of visitors and buyers — needs GA4 or Shopify Analytics.',
  'Conversion rate, add-to-cart rate and average order value — needs store analytics.',
  'Traffic sources and which channels bring buyers — needs GA4 or ad-platform data.',
  'New vs returning customer share and repeat purchase rate — needs Shopify customer data.',
  'Why shoppers hesitate — needs session recordings, heatmaps or customer surveys.',
];

/** Build the audience profile. Pure and deterministic. */
export function buildAudienceProfile(s: AudienceSignals): AudienceProfile {
  const observed: AudienceProfile['observed'] = [];
  if (s.platform && s.platform !== 'unknown')
    observed.push({ label: 'Platform', value: s.platform });
  if (s.currency) observed.push({ label: 'Currency', value: s.currency });
  if (s.country)
    observed.push({
      label: 'Storefront country',
      value: COUNTRY_NAMES[s.country.toUpperCase()] ?? s.country,
    });
  if (s.locale) observed.push({ label: 'Language', value: s.locale });
  const p = s.products.find((x) => x.price != null);
  if (p?.price != null)
    observed.push({
      label: 'Audited product price',
      value: `${money(p.price, s)} (${p.title})`,
    });
  if (p?.price != null && s.usd && (s.currency ?? 'USD').toUpperCase() !== 'USD')
    observed.push({ label: 'Prices', value: `In US dollars, ${s.usd.note}` });
  if (p?.productType) observed.push({ label: 'Product type', value: p.productType });
  if (s.apps.length)
    observed.push({ label: 'Apps detected', value: s.apps.slice(0, 8).join(', ') });

  const hypotheses = [
    geography(s),
    ...pricePositioning(s),
    genderSkew(s),
    lifeStage(s),
    interests(s),
    ...motivations(s),
  ]
    .filter((h): h is AudienceStatement => h !== null)
    .map((h) => ({ ...h, actions: actionsFor(h, s) }));

  // Summary from the structured parts (not by re-parsing sentences).
  const interestLabels = interestMatches(s).map((r) => r.label.toLowerCase());
  const region = regionOf(s);
  const band = priceBandOf(s);
  const parts = [
    interestLabels.length ? `interested in ${interestLabels.join(' and ')}` : null,
    region ? `based mainly in ${region}` : null,
    band ? `making ${band === 'impulse' ? 'an impulse' : `a ${band}`} purchase` : null,
  ].filter(Boolean);
  const summary =
    parts.length >= 2
      ? `Likely core customer: a shopper ${parts.join(', ')}. A hypothesis to validate with analytics.`
      : null;

  return { observed, hypotheses, unknowns: UNKNOWNS, summary };
}

// ---------------------------------------------------------------------------------------------
// Actions: what to change on the store for each hypothesis (CRO practice, not store facts)

const BAND_ACTIONS: Record<'impulse' | 'mid-market' | 'considered' | 'premium', string[]> = {
  impulse: [
    'Keep the path to cart to one or two taps: quick-add on collection cards and a sticky add-to-cart bar on mobile.',
    'Lift order value with bundles and quantity breaks (“2 for …”), since single items are low-ticket.',
    'Set the free-shipping threshold just above two items so shoppers add a second one.',
  ],
  'mid-market': [
    'Put the star rating and review count directly under the product title.',
    'Show shipping cost, delivery date and the returns window right next to the button.',
    'Use compare-at prices only for genuine reductions; fake anchors erode trust with comparison shoppers.',
  ],
  considered: [
    'Answer research questions on the page: specs, size/fit guidance, materials, care, comparison table.',
    'Show photo and video reviews plus a guarantee near the button.',
    'Offer instalments next to the price for higher-ticket items.',
    'Expect a longer purchase cycle: abandoned-cart and browse-abandonment emails matter more here.',
  ],
  premium: [
    'Invest in rich media: video, zoom and lifestyle imagery that justify the price.',
    'Lead with brand story, materials and craftsmanship rather than discounts.',
    'Add premium service cues: free express shipping, gift packaging, live chat.',
    'Avoid frequent sitewide discounting — it lowers perceived value for this buyer.',
  ],
};

const INTEREST_ACTIONS: Record<string, string[]> = {
  'Fashion & apparel': [
    'Add a size guide and fit notes (“model is 6′1″ wearing M”) beside the size picker.',
    'Cross-sell complete-the-look items on the product page.',
    'Show every colour as swatches with sold-out sizes greyed out.',
  ],
  'Beauty & skincare': [
    'List key ingredients and who the product is for (skin type, concern) above the fold.',
    'Use before/after or result reviews where genuine.',
    'Offer a routine bundle and a subscribe-and-save option.',
  ],
  'Health & wellness': [
    'Back claims with evidence and certifications; avoid vague promises.',
    'Offer subscribe-and-save for repeat purchases.',
    'Answer dosage/usage questions in an FAQ on the product page.',
  ],
  'Fitness & outdoors': [
    'Lead with performance specs (weight, materials, durability) and use-case photos.',
    'Show warranty and returns terms prominently.',
    'Cross-sell accessories used together.',
  ],
  'Home & living': [
    'Show dimensions, materials and in-room photos; consider a room-scale image.',
    'State delivery method and lead time for bulky items.',
    'Offer coordinating items as a set.',
  ],
  'Jewellery & accessories': [
    'State materials (e.g. 925 silver, 14k gold-plated) and sizing clearly.',
    'Offer gift packaging and personalisation.',
    'Use close-up and on-body imagery for scale.',
  ],
  Pets: [
    'Help shoppers choose by size/breed/age.',
    'List ingredients and safety information.',
    'Offer auto-replenishment for consumables.',
  ],
  'Tech & gadgets': [
    'Show compatibility, specs and what is in the box.',
    'Display warranty and support options.',
    'Bundle with chargers/cases.',
  ],
};

const MOTIVATION_ACTIONS: Record<string, string[]> = {
  gifting: [
    'Add gift wrap, gift message and gift receipts on the product page.',
    'Show order-by dates for occasions (Christmas, Mother’s Day).',
    'Create gift guides by budget and recipient.',
  ],
  values: [
    'Show certifications, materials and sourcing on the product page — specifics beat adjectives.',
    'Publish impact numbers only when verified.',
    'Explain packaging and end-of-life/recycling.',
  ],
  replenishment: [
    'Offer subscribe-and-save on the product page.',
    'Send replenishment reminders timed to usage.',
    'Sell 2–3 unit bundles at a small discount.',
  ],
  problem_solution: [
    'Lead with outcomes: results reviews, before/after where genuine.',
    'Place a money-back guarantee next to the button.',
    'Add an FAQ that answers the top objections.',
  ],
};

function actionsFor(h: AudienceStatement, s: AudienceSignals): string[] {
  switch (h.key) {
    case 'geography':
      return [
        'Show prices, delivery times and returns in the local currency and format.',
        'Offer the payment methods this market prefers (see Markets).',
        'Name the local carrier and a delivery date (“Delivered by Royal Mail in 1–2 days”).',
      ];
    case 'price_band': {
      const band = priceBandOf(s);
      return band ? BAND_ACTIONS[band] : [];
    }
    case 'price_sensitivity':
      return [
        'Show savings in money, not only percentages (“Save $12”).',
        'Prefer tiered offers (“Spend $75, save 10%”) to sitewide discounts — they raise order value.',
        'Show instalment amounts next to the price.',
        'Use bundles as a price anchor.',
      ];
    case 'gender':
      return /women|female/.test(h.statement)
        ? [
            'Show products on models of different sizes and add a size guide beside the variant picker.',
            'Surface photo reviews from similar customers.',
            'Add gift messaging for people buying for her.',
          ]
        : /men|male/.test(h.statement)
          ? [
              'Put concise specs and fit details first.',
              'Minimise checkout steps: express pay, few form fields.',
              'Run “gifts for him” guides around holidays.',
            ]
          : ['Give the homepage clear Women/Men paths.', 'Use mixed imagery on unisex products.'];
    case 'life_stage':
      return /children/.test(h.statement)
        ? [
            'Show age ranges, safety and certification information near the title.',
            'Offer easy exchanges for sizing.',
            'Add gift wrap and delivery-date guarantees.',
          ]
        : /over ~45/.test(h.statement)
          ? [
              'Use larger body text (16px+) and strong contrast.',
              'Show a phone number and live help.',
              'Keep checkout short and state guarantees clearly.',
            ]
          : [
              'Optimise mobile speed first.',
              'Use creator/UGC video on product pages.',
              'Offer instalments and student discounts.',
            ];
    case 'interests': {
      const labels = interestMatches(s).map((r) => r.label);
      return labels.flatMap((l) => INTEREST_ACTIONS[l] ?? []).slice(0, 4);
    }
    default:
      return MOTIVATION_ACTIONS[h.key] ?? [];
  }
}
