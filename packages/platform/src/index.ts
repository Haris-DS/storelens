import type { Platform } from '@storelens/shared';
import { neutralSteps, neutralizeText } from './neutral';
import { shopifyAdapter } from './shopify';
import type { PlatformAdapter } from './types';
import { wooCommerceAdapter } from './woocommerce';

export * from './types';
export { neutralSteps, neutralizeText } from './neutral';
export { shopifyAdapter } from './shopify';
export { WOO_OVERRIDES, wooCommerceAdapter } from './woocommerce';

const GENERIC_EDITOR = 'your store’s theme/site editor';

/** Any other platform (BigCommerce, Wix, Squarespace, unknown…): neutral wording, no deep links. */
export const genericAdapter: PlatformAdapter = {
  id: 'generic',
  label: 'your platform',
  editorName: GENERIC_EDITOR,
  connections: { orders: false, products: false, customers: false },
  adaptFixGuide(_checkId, guide) {
    return {
      what: neutralizeText(guide.what),
      why: neutralizeText(guide.why),
      steps: neutralSteps(guide, GENERIC_EDITOR),
      freeOption: neutralizeText(guide.freeOption),
      appOption: neutralizeText(guide.appOption),
      measure: neutralizeText(guide.measure),
      platform: 'generic',
      platformSpecific: false,
    };
  },
  editorLink() {
    return null;
  },
};

/**
 * The adapter for a store's platform. `unknown` maps to Shopify because the public audit only
 * accepts Shopify stores today (its guides are the existing Shopify text, unchanged).
 */
export function adapterFor(platform: Platform | null | undefined): PlatformAdapter {
  switch (platform) {
    case 'shopify':
    case 'unknown':
    case null:
    case undefined:
      return shopifyAdapter;
    case 'woocommerce':
      return wooCommerceAdapter;
    default:
      return genericAdapter;
  }
}
