import type { EditorTarget, PlatformAdapter, StoreRef } from './types';

/** Admin paths relative to https://{shop}.myshopify.com/admin (Shopify redirects to admin.shopify.com). */
const SHOPIFY_ADMIN_PATHS: Record<EditorTarget, string> = {
  theme: 'themes/current/editor',
  products: 'products',
  shipping: 'settings/shipping',
  apps: 'apps',
  checkout: 'settings/checkout',
  analytics: 'analytics',
};

/**
 * Shopify: the check library's fix guides are written for the Shopify theme editor, so they
 * pass through unchanged.
 */
export const shopifyAdapter: PlatformAdapter = {
  id: 'shopify',
  label: 'Shopify',
  editorName: 'the Shopify theme editor (Online Store → Themes → Customize)',
  connections: { orders: true, products: true, customers: true },
  adaptFixGuide(_checkId, guide) {
    return { ...guide, platform: 'shopify', platformSpecific: true };
  },
  editorLink(target, store: StoreRef) {
    const shop = store.shopifyShopDomain?.trim();
    if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop)) return null;
    return `https://${shop.toLowerCase()}/admin/${SHOPIFY_ADMIN_PATHS[target]}`;
  },
};
