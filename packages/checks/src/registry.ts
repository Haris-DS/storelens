import type { CheckDefinition } from './define-check.js';
import collectionBadges from './checks/collection/collection.badges.js';
import collectionFiltersSort from './checks/collection/collection.filters_sort.js';
import collectionPriceVisible from './checks/collection/collection.price_visible.js';
import collectionQuickAdd from './checks/collection/collection.quick_add.js';
import globalAnnouncementBar from './checks/global/global.announcement_bar.js';
import globalBrokenConsole from './checks/global/global.broken_console.js';
import globalCls from './checks/global/global.cls.js';
import globalContactReachability from './checks/global/global.contact_reachability.js';
import globalLcpMobile from './checks/global/global.lcp_mobile.js';
import globalPageWeight from './checks/global/global.page_weight.js';
import globalPoliciesLinked from './checks/global/global.policies_linked.js';
import globalReviewsApp from './checks/global/global.reviews_app.js';
import globalSearchVisible from './checks/global/global.search_visible.js';
import globalTapTargets from './checks/global/global.tap_targets.js';
import homeBestsellers from './checks/home/home.bestsellers.js';
import homePrimaryCta from './checks/home/home.primary_cta.js';
import homeSocialProof from './checks/home/home.social_proof.js';
import homeValuePropAboveFold from './checks/home/home.value_prop_above_fold.js';
import pdpAtcAboveFoldMobile from './checks/pdp/pdp.atc_above_fold_mobile.js';
import pdpBundleOrVolumeDiscount from './checks/pdp/pdp.bundle_or_volume_discount.js';
import pdpCrossSell from './checks/pdp/pdp.cross_sell.js';
import pdpDeliveryEstimate from './checks/pdp/pdp.delivery_estimate.js';
import pdpDescriptionStructure from './checks/pdp/pdp.description_structure.js';
import pdpExpressPayments from './checks/pdp/pdp.express_payments.js';
import pdpImageCount from './checks/pdp/pdp.image_count.js';
import pdpPriceClarity from './checks/pdp/pdp.price_clarity.js';
import pdpReviewsNearTitle from './checks/pdp/pdp.reviews_near_title.js';
import pdpShippingReturnsNearAtc from './checks/pdp/pdp.shipping_returns_near_atc.js';
import pdpStickyAtc from './checks/pdp/pdp.sticky_atc.js';
import pdpTrustBadges from './checks/pdp/pdp.trust_badges.js';
import pdpUrgencyHonest from './checks/pdp/pdp.urgency_honest.js';
import pdpVariantUx from './checks/pdp/pdp.variant_ux.js';

/**
 * Every check must be listed here (test/registry.test.ts asserts that every file under
 * src/checks is registered). Order determines report order within a category.
 */
export const ALL_CHECKS: readonly CheckDefinition[] = [
  // Global / Speed / Trust
  globalLcpMobile,
  globalCls,
  globalPageWeight,
  globalAnnouncementBar,
  globalSearchVisible,
  globalPoliciesLinked,
  globalContactReachability,
  globalReviewsApp,
  globalBrokenConsole,
  globalTapTargets,
  // Homepage
  homeValuePropAboveFold,
  homePrimaryCta,
  homeSocialProof,
  homeBestsellers,
  // Collection
  collectionFiltersSort,
  collectionPriceVisible,
  collectionQuickAdd,
  collectionBadges,
  // Product page
  pdpAtcAboveFoldMobile,
  pdpStickyAtc,
  pdpImageCount,
  pdpReviewsNearTitle,
  pdpPriceClarity,
  pdpShippingReturnsNearAtc,
  pdpDeliveryEstimate,
  pdpExpressPayments,
  pdpTrustBadges,
  pdpDescriptionStructure,
  pdpVariantUx,
  pdpCrossSell,
  pdpBundleOrVolumeDiscount,
  pdpUrgencyHonest,
];

export function getCheck(id: string): CheckDefinition | undefined {
  return ALL_CHECKS.find((c) => c.id === id);
}

export function checksForCategory(category: CheckDefinition['category']): CheckDefinition[] {
  return ALL_CHECKS.filter((c) => c.category === category);
}
