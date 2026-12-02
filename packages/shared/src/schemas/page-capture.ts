import { z } from 'zod';
import { DeviceSchema, PageTypeSchema } from './common';
import { DomSnapshotSchema } from './dom-snapshot';

export const StoredImageSchema = z.object({
  /** Object key in the storage bucket. */
  key: z.string().min(1).max(500),
  /** Public URL. */
  url: z.url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Device pixel ratio the screenshot was taken at; CSS px = image px / scale. */
  scale: z.number().positive(),
});
export type StoredImage = z.infer<typeof StoredImageSchema>;

export const ConsoleErrorSchema = z.object({
  message: z.string().max(1000),
  source: z.string().max(2048).optional(),
  /** Classified so checks can ignore third-party noise when relevant. */
  thirdParty: z.boolean(),
});
export type ConsoleError = z.infer<typeof ConsoleErrorSchema>;

export const ResourceSummarySchema = z.object({
  requestCount: z.number().int().min(0),
  /** Sum of transfer sizes in bytes (compressed over the wire where available). */
  transferBytes: z.number().min(0),
  /** Sum of decoded body sizes in bytes. */
  decodedBytes: z.number().min(0),
  thirdPartyHosts: z.array(z.string().max(253)).max(500),
  thirdPartyScriptCount: z.number().int().min(0),
  firstPartyScriptCount: z.number().int().min(0),
  byType: z.record(
    z.string().max(50),
    z.object({ count: z.number().int().min(0), bytes: z.number().min(0) }),
  ),
});
export type ResourceSummary = z.infer<typeof ResourceSummarySchema>;

/** Normalized Shopify `/cart.js` state captured after adding a product. */
export const CartStateSchema = z.object({
  itemCount: z.number().int().min(0),
  /** Minor units (cents). */
  totalPrice: z.number().min(0),
  currency: z.string().max(10),
  items: z
    .array(
      z.object({
        title: z.string().max(300),
        price: z.number().min(0),
        quantity: z.number().int().min(0),
        productId: z.number().optional(),
        variantId: z.number().optional(),
        handle: z.string().max(300).optional(),
      }),
    )
    .max(50),
});
export type CartState = z.infer<typeof CartStateSchema>;

/** Normalized Shopify product JSON (`/products/<handle>.js`) for the audited product page. */
export const ProductSummarySchema = z.object({
  id: z.number().optional(),
  handle: z.string().max(300),
  title: z.string().max(300),
  vendor: z.string().max(200).optional(),
  productType: z.string().max(200).optional(),
  /** Minor units. */
  price: z.number().min(0),
  compareAtPrice: z.number().min(0).nullable(),
  available: z.boolean(),
  imageCount: z.number().int().min(0),
  /** Media types from `media[]`: image, video, external_video, model. */
  mediaTypes: z.array(z.string().max(30)).max(100),
  hasVideo: z.boolean(),
  options: z
    .array(z.object({ name: z.string().max(100), values: z.array(z.string().max(100)).max(100) }))
    .max(3),
  variantCount: z.number().int().min(0),
  unavailableVariantCount: z.number().int().min(0),
  descriptionHtmlLength: z.number().int().min(0),
  /** Plain-text description (HTML stripped), capped. */
  descriptionText: z.string().max(5000),
  tags: z.array(z.string().max(100)).max(100),
});
export type ProductSummary = z.infer<typeof ProductSummarySchema>;

export const PageCaptureSchema = z.object({
  pageType: PageTypeSchema,
  device: DeviceSchema,
  /** URL we navigated to. */
  url: z.url(),
  /** URL after redirects. */
  finalUrl: z.url(),
  httpStatus: z.number().int().min(0).max(999).nullable(),
  loadTimeMs: z.number().min(0),
  dom: DomSnapshotSchema,
  screenshots: z.object({
    fullPage: StoredImageSchema.nullable(),
    aboveFold: StoredImageSchema.nullable(),
  }),
  consoleErrors: z.array(ConsoleErrorSchema).max(200),
  resources: ResourceSummarySchema,
  cart: CartStateSchema.optional(),
  /** For `product` pages on Shopify: data from `/products/<handle>.js`. */
  product: ProductSummarySchema.optional(),
  /** For `cart_drawer`: whether a drawer opened after clicking add-to-cart on the PDP. */
  drawerOpened: z.boolean().optional(),
  /**
   * Restrict checks to part of the page (the open cart drawer): only elements whose idx is
   * listed are visible to checks, and `text` replaces the page's body text. An empty list means
   * "nothing" (no drawer opened), so drawer checks never read product-page elements.
   */
  scope: z
    .object({
      idx: z.array(z.number().int().min(0)).max(5000),
      text: z.string().max(20_000),
    })
    .optional(),
  /**
   * Tracking requests the page sent while loading, by pixel key (see pixels.ts): proof a tag
   * fired, including tags inside Shopify's sandboxed Customer Events.
   */
  pixelHits: z
    .array(
      z.object({
        key: z.string().max(40),
        count: z.number().int().min(0),
        ids: z.array(z.string().max(64)).max(5),
      }),
    )
    .max(40)
    .optional(),
  /**
   * Automated accessibility scan (axe-core, WCAG 2 A/AA rules) of this page, when it ran.
   * Only rule violations are kept; axe cannot detect every accessibility problem.
   */
  a11y: z
    .object({
      violations: z
        .array(
          z.object({
            id: z.string().max(100),
            impact: z.enum(['minor', 'moderate', 'serious', 'critical']).nullable(),
            help: z.string().max(300),
            helpUrl: z.string().max(500),
            /** Number of elements affected. */
            nodes: z.number().int().min(0),
            /** CSS selectors of up to 3 affected elements. */
            targets: z.array(z.string().max(500)).max(3),
          }),
        )
        .max(60),
      /** Number of rules that passed. */
      passes: z.number().int().min(0),
    })
    .optional(),
  capturedAt: z.iso.datetime({ offset: true }),
});
export type PageCapture = z.infer<typeof PageCaptureSchema>;
