import { UpliftRangeSchema, type UpliftRange } from '@storelens/shared';
import type { CheckDefinition } from '../define-check';

/**
 * Sourced uplift ranges for the revenue estimator (Phase 2, B1; policy in ADR-015).
 *
 * Rules:
 * - A range exists only when a published study supports it. Checks without a defensible
 *   source have no range and therefore no revenue estimate — the report says so.
 * - Every range states how it was derived from the source so the merchant (and the admin,
 *   who can override any range) can judge it.
 * - Ranges are deliberately conservative: we credit a fraction of what the studies report
 *   because a single storefront fix never reproduces a controlled study.
 */

export const UPLIFT_SOURCES = {
  deloitteSpeed: {
    url: 'https://web.dev/case-studies/milliseconds-make-millions',
    title: 'Deloitte & Google, "Milliseconds Make Millions" (37 brands, 30M sessions, 2019)',
    finding:
      'A 0.1 s mobile speed improvement was associated with +8.4% retail conversions and +9.2% AOV.',
  },
  baymardAbandonment: {
    url: 'https://baymard.com/lists/cart-abandonment-rate',
    title: 'Baymard Institute, reasons for checkout abandonment (US shoppers, 2025)',
    finding:
      'Average cart abandonment ≈70%. Of shoppers who abandoned for a fixable reason: 40% extra costs, 20% slow delivery, 19% did not trust the site with card details, 17% site errors, 13% returns policy, 12% could not see the total cost up-front.',
  },
  spiegelReviews: {
    url: 'https://spiegel.medill.northwestern.edu/how-online-reviews-influence-sales/',
    title: 'Spiegel Research Center (Northwestern), "How Online Reviews Influence Sales" (2017)',
    finding:
      'Purchase likelihood for a product with five reviews was 270% higher than with none; most of the gain comes from the first five reviews.',
  },
} as const;

/**
 * Baymard-derived conversion uplift. If a share `s` of fixable abandonments cite a reason and a
 * fix recovers 5–15% of those shoppers, the relative conversion lift is
 * `0.70 × s × recovery / 0.30` (abandoners converted, relative to the 30% who already buy).
 */
function baymard(share: number, reason: string): UpliftRange {
  const factor = (0.7 * share) / 0.3;
  return UpliftRangeSchema.parse({
    metric: 'conversion_rate',
    low: round(factor * 0.05),
    high: round(factor * 0.15),
    source: {
      url: UPLIFT_SOURCES.baymardAbandonment.url,
      note: `Baymard 2025: ${Math.round(share * 100)}% of fixable abandonments cite "${reason}". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline).`,
    },
  });
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Check id → uplift range. Keep this map small and every entry defensible. */
export const CHECK_UPLIFTS: Readonly<Record<string, UpliftRange>> = {
  // Speed — Deloitte measured +8.4% retail conversions per 0.1 s. Moving LCP from "poor"
  // (>4 s) to "good" (<2.5 s) is far more than 0.1 s, but gains diminish, so we credit between
  // half of one step and one step.
  'global.lcp_mobile': UpliftRangeSchema.parse({
    metric: 'conversion_rate',
    low: 0.042,
    high: 0.084,
    source: {
      url: UPLIFT_SOURCES.deloitteSpeed.url,
      note: 'Deloitte/Google 2019: +8.4% retail conversions per 0.1 s faster on mobile. Range credits half to one such step for taking LCP from poor to good.',
    },
  }),
  'global.page_weight': UpliftRangeSchema.parse({
    metric: 'conversion_rate',
    low: 0.021,
    high: 0.042,
    source: {
      url: UPLIFT_SOURCES.deloitteSpeed.url,
      note: 'Deloitte/Google 2019: +8.4% retail conversions per 0.1 s faster on mobile. Range credits a quarter to half of one step for trimming heavy assets and scripts.',
    },
  }),

  // Shipping-cost and total-cost transparency — Baymard "extra costs too high" (40%) and
  // "couldn't see total cost up-front" (12%).
  'cart.totals_clarity': baymard(0.12, "I couldn't see / calculate total order cost up-front"),
  'pdp.shipping_returns_near_atc': baymard(0.4, 'Extra costs too high (shipping, tax, fees)'),
  'aov.free_shipping_threshold': baymard(0.4, 'Extra costs too high (shipping, tax, fees)'),

  // Delivery expectations — Baymard "delivery was too slow" (20%).
  'pdp.delivery_estimate': baymard(0.2, 'Delivery was too slow'),

  // Trust — Baymard "didn't trust the site with my credit card information" (19%).
  'pdp.trust_badges': baymard(0.19, "I didn't trust the site with my credit card information"),
  'global.policies_linked': baymard(0.13, "Returns policy wasn't satisfactory"),

  // Site errors — Baymard "website had errors / crashed" (17%).
  'global.broken_console': baymard(0.17, 'Website had errors / crashed'),

  // Reviews — Spiegel: products with reviews convert far better than those without. We credit a
  // small fraction because most stores already show some social proof somewhere.
  'global.reviews_app': UpliftRangeSchema.parse({
    metric: 'conversion_rate',
    low: 0.05,
    high: 0.15,
    source: {
      url: UPLIFT_SOURCES.spiegelReviews.url,
      note: 'Spiegel 2017: five reviews raised purchase likelihood 270% vs none. Range credits 5–15% for starting to collect and display reviews store-wide.',
    },
  }),
  'pdp.reviews_near_title': UpliftRangeSchema.parse({
    metric: 'conversion_rate',
    low: 0.02,
    high: 0.06,
    source: {
      url: UPLIFT_SOURCES.spiegelReviews.url,
      note: 'Spiegel 2017: displayed reviews drive purchase likelihood. Range credits 2–6% for surfacing an existing rating next to the title where shoppers decide.',
    },
  }),
};

/** Attach the sourced uplift range (if any) to a check definition's metadata. */
export function withUplift(check: CheckDefinition): CheckDefinition {
  const uplift = CHECK_UPLIFTS[check.id];
  if (!uplift) return check;
  const meta = { ...check.meta, uplift };
  return { ...check, uplift, meta };
}
