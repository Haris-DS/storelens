import { z } from 'zod';
import { PlatformSchema } from './common';

/** Categories of third-party apps we recognize by script signature (no vendor endorsement). */
export const APP_CATEGORIES = [
  'reviews',
  'upsell_cross_sell',
  'bundles_volume_discounts',
  'post_purchase',
  'free_shipping_bar',
  'live_chat',
  'email_sms_marketing',
  'loyalty',
  'subscriptions',
  'search_filters',
  'countdown_urgency',
  'trust_badges',
  'gift_options',
  'payments_bnpl',
  'analytics',
  'page_builder',
  'other',
] as const;
export type AppCategory = (typeof APP_CATEGORIES)[number];
export const AppCategorySchema = z.enum(APP_CATEGORIES);

export const DetectedAppSchema = z.object({
  /** Display name of the app (as recognized). */
  name: z.string().max(100),
  category: AppCategorySchema,
  /** Which script host/URL matched. */
  matchedOn: z.string().max(2048),
});
export type DetectedApp = z.infer<typeof DetectedAppSchema>;

export const PlatformInfoSchema = z.object({
  platform: PlatformSchema,
  /** 0–1 confidence in the platform classification. */
  confidence: z.number().min(0).max(1),
  /** Human-readable signals, e.g. "cdn.shopify.com assets", "/cart.js returned JSON". */
  signals: z.array(z.string().max(200)).max(50),
  shopify: z
    .object({
      /** The `*.myshopify.com` domain if discovered (from `Shopify.shop`). */
      shopDomain: z.string().max(253).optional(),
      themeName: z.string().max(200).optional(),
      themeSchemaName: z.string().max(200).optional(),
      themeSchemaVersion: z.string().max(50).optional(),
      themeId: z.number().optional(),
      currency: z.string().max(10).optional(),
      country: z.string().max(10).optional(),
      locale: z.string().max(20).optional(),
    })
    .optional(),
  detectedApps: z.array(DetectedAppSchema).max(100),
  passwordProtected: z.boolean(),
  botProtected: z.boolean(),
});
export type PlatformInfo = z.infer<typeof PlatformInfoSchema>;
