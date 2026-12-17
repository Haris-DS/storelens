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
        /**
         * The selling plan the line is sold with (`selling_plan_allocation`), null when it has none
         * (a one-time purchase). Absent when it was not read (older captures): never read that as
         * "one-time".
         */
        sellingPlan: z
          .object({
            id: z
              .string()
              .regex(/^\d{1,20}$/)
              .nullable(),
            name: z.string().max(100),
            /** `recurring_deliveries`; null = not said. */
            recurring: z.boolean().nullable(),
          })
          .nullable()
          .optional(),
      }),
    )
    .max(50),
});
export type CartState = z.infer<typeof CartStateSchema>;

/** How many of a product's selling plans a capture keeps. */
export const SELLING_PLANS_MAX = 50;

/**
 * The selling plans Shopify lists for a product (`selling_plan_groups`). Pre-orders and
 * try-before-you-buy are selling plans too, so a plan is not by itself a subscription.
 */
export const SellingPlansSchema = z.object({
  /** How many plans Shopify lists, before the cap on `plans`. */
  count: z.number().int().min(0),
  plans: z
    .array(
      z.object({
        /** What a `selling_plan` form field submits; null when it could not be read exactly. */
        id: z
          .string()
          .regex(/^\d{1,20}$/)
          .nullable(),
        name: z.string().max(100),
        /** `recurring_deliveries`: whether the plan includes several deliveries; null = not said. */
        recurring: z.boolean().nullable(),
      }),
    )
    .max(SELLING_PLANS_MAX),
});
export type SellingPlans = z.infer<typeof SellingPlansSchema>;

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
  /** Absent when unknown (older captures, or JSON that does not say): never read it as "none". */
  sellingPlans: SellingPlansSchema.optional(),
});
export type ProductSummary = z.infer<typeof ProductSummarySchema>;

/**
 * What our test visit saw when it picked the product page's one-time purchase option, on a page
 * whose form held a selling plan before anything was chosen. `plansBefore` and `plansAfter` are the
 * `selling_plan` values the form would submit before and after.
 */
export const OneTimeTrialSchema = z.object({
  /** The words of the option that was picked. */
  label: z.string().max(120),
  plansBefore: z.array(z.string().max(40)).max(5),
  plansAfter: z.array(z.string().max(40)).max(5),
  /** The option was selected before our visit picked it. Absent in older captures. */
  selected: z.boolean().optional(),
  /** Anything in the purchase area changed after the pick. Plain text does not react. */
  reacted: z.boolean(),
});
export type OneTimeTrial = z.infer<typeof OneTimeTrialSchema>;

const OverlayBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().min(0),
  h: z.number().min(0),
});

/** A popup / modal seen while a shopper's first page loaded (before we dismissed it). */
export const PopupObservationSchema = z.object({
  kind: z.enum(['newsletter', 'discount', 'cookie', 'age_gate', 'geo', 'other']),
  /** Time from navigation start until the popup was first visible. */
  appearedAfterMs: z.number().int().min(0),
  /** Share of the viewport it covers (0–1). */
  coverage: z.number().min(0).max(1),
  hasEmailInput: z.boolean(),
  /** A discount / free gift / % off offer is mentioned. */
  hasOffer: z.boolean(),
  /** Visible text of the popup (headline + offer), truncated. */
  text: z.string().max(240),
  /** Close control: found, and its tap size in CSS px (null when none was found). */
  close: z.object({ w: z.number().min(0), h: z.number().min(0) }).nullable(),
  /** Page scrolling was locked while it was open. */
  locksScroll: z.boolean(),
  box: OverlayBoxSchema,
  /** Viewport screenshot taken when the popup appeared. */
  screenshot: StoredImageSchema.nullable(),
});
export type PopupObservation = z.infer<typeof PopupObservationSchema>;

/** A small element fixed on screen (chat bubble, sticky bar, cookie bar) after popups closed. */
export const FloatingElementSchema = z.object({
  kind: z.enum(['chat', 'cookie_bar', 'sticky_bar', 'other']),
  label: z.string().max(80),
  /** Viewport coordinates at scroll position 0. */
  box: OverlayBoxSchema,
});
export type FloatingElement = z.infer<typeof FloatingElementSchema>;

export const OverlayReportSchema = z.object({
  /**
   * How long we actually watched for popups: ms from navigation start to our last look (0 = not
   * watched). Older reports stored the configured watch time here instead.
   */
  watchedMs: z.number().int().min(0),
  /**
   * When we first looked for popups (ms from navigation start). A popup that was already open at
   * that first look may have appeared earlier, so its `appearedAfterMs` is only an upper bound.
   * Absent in older reports.
   */
  firstLookMs: z.number().int().min(0).optional(),
  popups: z.array(PopupObservationSchema).max(5),
  floating: z.array(FloatingElementSchema).max(12),
  /**
   * Product pages: what covered the add-to-cart button when it was scrolled into view
   * (null = nothing covered it; absent = not tested).
   */
  atcCoveredBy: FloatingElementSchema.pick({ kind: true, label: true }).nullable().optional(),
});
export type OverlayReport = z.infer<typeof OverlayReportSchema>;

export const PageCaptureSchema = z.object({
  pageType: PageTypeSchema,
  device: DeviceSchema,
  /** URL we navigated to. */
  url: z.url(),
  /** URL after redirects. */
  finalUrl: z.url(),
  /**
   * HTTP status of the main document that was captured (after redirects, and after any reload
   * such as a solved bot challenge). null when unknown.
   */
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
  /**
   * For `cart` captures: whether the crawler put a product in the cart before capturing it.
   * `false` means the page could only show an empty cart (products are added automatically on
   * Shopify stores only). Absent when unknown; `cart.itemCount` wins when present.
   */
  addedToCart: z.boolean().optional(),
  /** For `product` pages on Shopify: data from `/products/<handle>.js`. */
  product: ProductSummarySchema.optional(),
  /** For `product` pages on Shopify: absent when no one-time option was tried. */
  oneTimeTrial: OneTimeTrialSchema.optional(),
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
  /**
   * Popups seen on a shopper's first page (fresh session) and elements fixed on screen
   * afterwards. Present on the first mobile page and on mobile product pages.
   */
  overlays: OverlayReportSchema.optional(),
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
