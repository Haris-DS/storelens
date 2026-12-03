import type { CheckDefinition } from './define-check';
import { withUplift } from './lib/uplift';
import landingCtaAboveFold from './checks/landing/landing.cta_above_fold';
import landingProductLinks from './checks/landing/landing.product_links';
import landingReadability from './checks/landing/landing.readability';
import landingSocialProof from './checks/landing/landing.social_proof';
import landingSeoBasics from './checks/landing/landing.seo_basics';
import aovFreeShippingThreshold from './checks/aov/aov.free_shipping_threshold';
import aovGiftOptions from './checks/aov/aov.gift_options';
import aovPostPurchaseUpsell from './checks/aov/aov.post_purchase_upsell';
import cartDiscountFieldPlacement from './checks/cart/cart.discount_field_placement';
import cartExpressCheckout from './checks/cart/cart.express_checkout';
import cartFreeShippingBar from './checks/cart/cart.free_shipping_bar';
import cartTotalsClarity from './checks/cart/cart.totals_clarity';
import cartType from './checks/cart/cart.type';
import cartUpsell from './checks/cart/cart.upsell';
import collectionBadges from './checks/collection/collection.badges';
import collectionFiltersSort from './checks/collection/collection.filters_sort';
import collectionPriceVisible from './checks/collection/collection.price_visible';
import collectionQuickAdd from './checks/collection/collection.quick_add';
import globalAccessibility from './checks/global/global.accessibility';
import globalAnnouncementBar from './checks/global/global.announcement_bar';
import globalBrokenConsole from './checks/global/global.broken_console';
import globalCls from './checks/global/global.cls';
import globalAnalyticsGa4 from './checks/global/global.analytics_ga4';
import globalBehaviourAnalytics from './checks/global/global.behaviour_analytics';
import globalAbTestingReady from './checks/global/global.ab_testing_ready';
import globalPopupTiming from './checks/global/global.popup_timing';
import globalPopupIntrusive from './checks/global/global.popup_intrusive';
import pdpOverlayBlocksBuy from './checks/pdp/pdp.overlay_blocks_buy';
import globalContactReachability from './checks/global/global.contact_reachability';
import globalLcpMobile from './checks/global/global.lcp_mobile';
import globalInpMobile from './checks/global/global.inp_mobile';
import globalMainThreadBlocking from './checks/global/global.main_thread_blocking';
import globalRenderBlocking from './checks/global/global.render_blocking';
import globalImageDelivery from './checks/global/global.image_delivery';
import globalThirdPartyCost from './checks/global/global.third_party_cost';
import globalUnusedJavascript from './checks/global/global.unused_javascript';
import globalPageWeight from './checks/global/global.page_weight';
import globalPoliciesLinked from './checks/global/global.policies_linked';
import globalReviewsApp from './checks/global/global.reviews_app';
import globalSearchVisible from './checks/global/global.search_visible';
import globalTapTargets from './checks/global/global.tap_targets';
import homeBestsellers from './checks/home/home.bestsellers';
import homePrimaryCta from './checks/home/home.primary_cta';
import homeSocialProof from './checks/home/home.social_proof';
import homeValuePropAboveFold from './checks/home/home.value_prop_above_fold';
import pdpAtcAboveFoldMobile from './checks/pdp/pdp.atc_above_fold_mobile';
import pdpBundleOrVolumeDiscount from './checks/pdp/pdp.bundle_or_volume_discount';
import pdpSubscribeAndSave from './checks/pdp/pdp.subscribe_and_save';
import pdpPhotoReviews from './checks/pdp/pdp.photo_reviews';
import pdpCrossSell from './checks/pdp/pdp.cross_sell';
import pdpDeliveryEstimate from './checks/pdp/pdp.delivery_estimate';
import pdpDescriptionStructure from './checks/pdp/pdp.description_structure';
import pdpExpressPayments from './checks/pdp/pdp.express_payments';
import pdpImageCount from './checks/pdp/pdp.image_count';
import pdpPriceClarity from './checks/pdp/pdp.price_clarity';
import pdpReviewsNearTitle from './checks/pdp/pdp.reviews_near_title';
import pdpShippingReturnsNearAtc from './checks/pdp/pdp.shipping_returns_near_atc';
import pdpStickyAtc from './checks/pdp/pdp.sticky_atc';
import pdpTrustBadges from './checks/pdp/pdp.trust_badges';
import pdpUrgencyHonest from './checks/pdp/pdp.urgency_honest';
import pdpVariantUx from './checks/pdp/pdp.variant_ux';

/**
 * Every check must be listed here (test/registry.test.ts asserts that every file under
 * src/checks is registered). Order determines report order within a category.
 */
const REGISTERED: readonly CheckDefinition[] = [
  // The merchant’s own page first (only runs when they pasted one).
  landingCtaAboveFold,
  landingProductLinks,
  landingReadability,
  landingSocialProof,
  landingSeoBasics,
  // Global / Speed / Trust
  globalLcpMobile,
  globalAccessibility,
  globalInpMobile,
  globalMainThreadBlocking,
  globalRenderBlocking,
  globalImageDelivery,
  globalThirdPartyCost,
  globalUnusedJavascript,
  globalCls,
  globalPageWeight,
  globalAnnouncementBar,
  globalSearchVisible,
  globalPoliciesLinked,
  globalContactReachability,
  globalReviewsApp,
  globalBrokenConsole,
  globalTapTargets,
  globalPopupTiming,
  globalPopupIntrusive,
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
  pdpOverlayBlocksBuy,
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
  pdpSubscribeAndSave,
  pdpPhotoReviews,
  pdpUrgencyHonest,
  // Cart / checkout entry
  cartType,
  cartFreeShippingBar,
  cartUpsell,
  cartExpressCheckout,
  cartTotalsClarity,
  cartDiscountFieldPlacement,
  // AOV levers (store-level)
  aovFreeShippingThreshold,
  aovPostPurchaseUpsell,
  aovGiftOptions,
  // Measurement & testing readiness (not scored)
  globalAnalyticsGa4,
  globalBehaviourAnalytics,
  globalAbTestingReady,
];

/** Registered checks with their sourced uplift ranges attached (Phase 2, B1 — see lib/uplift.ts). */
export const ALL_CHECKS: readonly CheckDefinition[] = REGISTERED.map(withUplift);

export function getCheck(id: string): CheckDefinition | undefined {
  return ALL_CHECKS.find((c) => c.id === id);
}

export function checksForCategory(category: CheckDefinition['category']): CheckDefinition[] {
  return ALL_CHECKS.filter((c) => c.category === category);
}
