import { z } from 'zod';
import { DeviceSchema, PageTypeSchema } from './common.js';
import { DomSnapshotSchema } from './dom-snapshot.js';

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
  /** For `cart_drawer`: whether a drawer opened after clicking add-to-cart on the PDP. */
  drawerOpened: z.boolean().optional(),
  capturedAt: z.iso.datetime({ offset: true }),
});
export type PageCapture = z.infer<typeof PageCaptureSchema>;
