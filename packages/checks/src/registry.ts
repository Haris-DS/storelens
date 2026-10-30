import type { CheckDefinition } from './define-check.js';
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
];

export function getCheck(id: string): CheckDefinition | undefined {
  return ALL_CHECKS.find((c) => c.id === id);
}

export function checksForCategory(category: CheckDefinition['category']): CheckDefinition[] {
  return ALL_CHECKS.filter((c) => c.category === category);
}
