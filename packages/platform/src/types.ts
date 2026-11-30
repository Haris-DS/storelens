import type { FixGuide, Platform } from '@storelens/shared';

/** Platforms with their own fix-step wording. Everything else uses `generic`. */
export type PlatformId = 'shopify' | 'woocommerce' | 'generic';

/** Admin destinations a fix step can deep-link to. */
export type EditorTarget = 'theme' | 'products' | 'shipping' | 'apps' | 'checkout' | 'analytics';

export interface StoreRef {
  /** Canonical store origin, e.g. https://www.example.com */
  url: string;
  /** e.g. example.myshopify.com, when detected. */
  shopifyShopDomain?: string | null;
}

/** A fix guide rendered for one platform. */
export interface PlatformFixGuide extends FixGuide {
  platform: PlatformId;
  /**
   * True when the steps were written for this platform. False means the steps are the
   * platform-neutral fallback (the UI says so instead of showing another platform's menus).
   */
  platformSpecific: boolean;
}

/** Steps and options a platform overrides for one check (what/why stay shared). */
export type FixGuideOverride = Pick<FixGuide, 'steps'> &
  Partial<Pick<FixGuide, 'freeOption' | 'appOption' | 'measure'>>;

/**
 * Platform logic behind one interface (Growth Suite Module 1). Checks keep a single
 * definition; whatever is platform-specific — fix steps, admin links, wording, which data
 * connections exist — comes from the adapter for the store's detected or connected platform.
 */
export interface PlatformAdapter {
  id: PlatformId;
  /** "Shopify", "WooCommerce", "your platform". */
  label: string;
  /** Where merchants make theme changes, used in UI copy. */
  editorName: string;
  /** Data connections this platform supports (Phase 2 wires them up). */
  connections: { orders: boolean; products: boolean; customers: boolean };
  /** Render a check's fix guide for this platform. */
  adaptFixGuide(checkId: string, guide: FixGuide): PlatformFixGuide;
  /** Deep link into the store's admin, or null when the platform has no stable URL for it. */
  editorLink(target: EditorTarget, store: StoreRef): string | null;
}

export type { FixGuide, Platform };
