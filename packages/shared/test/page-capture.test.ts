import { describe, expect, it } from 'vitest';
import { OverlayReportSchema, PageCaptureSchema, ProductSummarySchema } from '../src/index';

/** A capture as stored before `firstLookMs` / `addedToCart` existed. */
const storedCapture = {
  pageType: 'cart',
  device: 'mobile',
  url: 'https://example.com/cart',
  finalUrl: 'https://example.com/cart',
  httpStatus: 200,
  loadTimeMs: 1200,
  dom: {
    url: 'https://example.com/cart',
    title: 'Your cart',
    viewport: { width: 390, height: 844 },
    documentHeight: 1800,
    documentWidth: 390,
    html: '<html><body><h1>Your cart</h1></body></html>',
    htmlTruncated: false,
    bodyText: 'Your cart',
    elements: [],
    headings: [],
    scriptHosts: [],
    scriptSrcs: [],
    inlineScriptCount: 0,
    stylesheetCount: 0,
    imageCount: 0,
    jsonLd: [],
    meta: {},
    hasProductForm: false,
    extractedAt: '2026-11-01T10:00:00.000Z',
  },
  screenshots: { fullPage: null, aboveFold: null },
  consoleErrors: [],
  resources: {
    requestCount: 10,
    transferBytes: 1000,
    decodedBytes: 2000,
    thirdPartyHosts: [],
    thirdPartyScriptCount: 0,
    firstPartyScriptCount: 1,
    byType: {},
  },
  overlays: { watchedMs: 8000, popups: [], floating: [] },
  capturedAt: '2026-11-01T10:00:01.000Z',
};

describe('PageCaptureSchema (backward compatible)', () => {
  it('still parses captures stored before the accuracy fields existed', () => {
    const parsed = PageCaptureSchema.parse(storedCapture);
    expect(parsed.addedToCart).toBeUndefined();
    expect(parsed.overlays?.firstLookMs).toBeUndefined();
    expect(parsed.overlays?.watchedMs).toBe(8000);
  });

  it('accepts whether the crawler filled the cart and when popups were first looked for', () => {
    const parsed = PageCaptureSchema.parse({
      ...storedCapture,
      addedToCart: false,
      overlays: { watchedMs: 3400, firstLookMs: 2100, popups: [], floating: [] },
    });
    expect(parsed.addedToCart).toBe(false);
    expect(parsed.overlays).toMatchObject({ watchedMs: 3400, firstLookMs: 2100 });
  });

  it('reads a product stored before selling plans as unknown, not as none', () => {
    const product = {
      handle: 'vanilla-protein',
      title: 'Vanilla Protein',
      price: 4900,
      compareAtPrice: null,
      available: true,
      imageCount: 1,
      mediaTypes: ['image'],
      hasVideo: false,
      options: [],
      variantCount: 1,
      unavailableVariantCount: 0,
      descriptionHtmlLength: 0,
      descriptionText: '',
      tags: [],
    };
    const stored = PageCaptureSchema.parse({ ...storedCapture, pageType: 'product', product });
    expect(stored.product).toEqual(product);
    expect(stored.product?.sellingPlans).toBeUndefined();

    const plan = { id: '690001', name: 'Delivered monthly', recurring: true };
    const withPlans = (plans: object[]) =>
      ProductSummarySchema.safeParse({ ...product, sellingPlans: { count: plans.length, plans } });
    expect(withPlans([]).data?.sellingPlans).toEqual({ count: 0, plans: [] });
    expect(withPlans([plan]).data?.sellingPlans?.plans).toEqual([plan]);
    expect(withPlans(Array.from({ length: 51 }, () => plan)).success).toBe(false);
  });

  it('rejects impossible watch times', () => {
    expect(
      OverlayReportSchema.safeParse({ watchedMs: 8000, firstLookMs: -1, popups: [], floating: [] })
        .success,
    ).toBe(false);
    expect(
      OverlayReportSchema.safeParse({ watchedMs: 1.5, popups: [], floating: [] }).success,
    ).toBe(false);
  });
});
