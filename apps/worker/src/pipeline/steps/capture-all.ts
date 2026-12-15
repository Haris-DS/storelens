import type { BrowserContext, Page } from 'playwright';
import { detectApps } from '@storelens/checks';
import {
  CRAWL_BUDGET,
  type Device,
  type PageCapture,
  type PageType,
  type PlatformInfo,
} from '@storelens/shared';
import type { Logger } from 'pino';
import { capturePage, type CaptureArtifacts } from '../../browser/capture';
import type { AuditBrowser } from '../../browser/manager';
import {
  addToCart,
  clickAddToCartAndDetectDrawer,
  fetchCartState,
  fetchProductJson,
  toProductSummary,
  tryOneTimePurchase,
} from '../../browser/shopify-cart';
import type { RequestThrottle } from '../../net/http';
import type { RobotsPolicy } from '../../services/robots';
import type { Storage } from '../../services/storage';
import type { DiscoveredPages } from './discover-pages';

export interface CaptureAllInput {
  auditId: string;
  browser: AuditBrowser;
  pages: DiscoveredPages;
  platform: PlatformInfo;
  robots: RobotsPolicy;
  storage: Storage;
  throttle: RequestThrottle;
  storeHostname: string;
  log: Logger;
  /** Crawl deadline (ms since epoch): PRD max 90s for the crawl step. */
  deadline?: number;
  onProgress?(message: string): void;
}

export interface CaptureAllResult {
  captures: PageCapture[];
  artifacts: Map<string, CaptureArtifacts>;
  /** Platform info enriched with apps detected from runtime script URLs. */
  platform: PlatformInfo;
  skipped: string[];
}

/** How long a shopper's first page is watched for popups (most appear within 3–8 s). */
const POPUP_WATCH_MS = 8_000;

export const artifactKey = (pageType: PageType, device: Device): string => `${pageType}:${device}`;

/**
 * Step 4 — Capture every discovered page on mobile and desktop, plus the Shopify cart flow
 * (add to cart → drawer detection → /cart). Mobile first: it carries the most weight.
 */
export async function captureAll(input: CaptureAllInput): Promise<CaptureAllResult> {
  const deadline = input.deadline ?? Date.now() + CRAWL_BUDGET.maxDurationMs;
  const captures: PageCapture[] = [];
  const artifacts = new Map<string, CaptureArtifacts>();
  const skipped: string[] = [];
  const scriptUrls = new Set<string>();
  let urlsVisited = 0;

  const remaining = () => deadline - Date.now();
  const canVisit = () => urlsVisited < CRAWL_BUDGET.maxPages * 2 && remaining() > 8_000;

  const record = (capture: PageCapture, art: CaptureArtifacts) => {
    captures.push(capture);
    artifacts.set(artifactKey(capture.pageType, capture.device), art);
    for (const s of capture.dom.scriptSrcs) scriptUrls.add(s);
  };

  // The first mobile page is a shopper's first visit (fresh session): watch it for popups.
  let firstMobileVisit = true;

  const visit = async (
    context: BrowserContext,
    url: string,
    pageType: PageType,
    device: Device,
  ): Promise<Page | null> => {
    if (!canVisit()) {
      skipped.push(`${pageType} (${device}): crawl budget exhausted`);
      return null;
    }
    if (!input.robots.canFetch(url)) {
      skipped.push(`${pageType} (${device}): disallowed by robots.txt`);
      return null;
    }
    await input.throttle.wait();
    urlsVisited += 1;
    input.onProgress?.(`Capturing ${pageType} page on ${device}`);
    const watchPopupsMs =
      device === 'mobile' && firstMobileVisit && remaining() > 60_000 ? POPUP_WATCH_MS : 0;
    if (device === 'mobile') firstMobileVisit = false;
    try {
      const result = await capturePage({
        watchPopupsMs,
        detectOverlays:
          device === 'mobile' &&
          (pageType === 'home' || pageType === 'product' || pageType === 'landing'),
        context,
        url,
        pageType,
        device,
        auditId: input.auditId,
        storeHostname: input.storeHostname,
        storage: input.storage,
        log: input.log,
        deadline,
      });
      record(result.capture, result.artifacts);
      return result.page;
    } catch (error) {
      input.log.warn({ err: error, url, pageType, device }, 'page capture failed');
      skipped.push(
        `${pageType} (${device}): ${error instanceof Error ? error.message.split('\n')[0] : 'capture failed'}`,
      );
      return null;
    }
  };

  for (const device of ['mobile', 'desktop'] as const) {
    const context = await input.browser.newContext(device);
    try {
      // The page the merchant pasted comes first so it is never lost to the crawl budget.
      if (input.pages.landing) {
        const landing = await visit(context, input.pages.landing, 'landing', device);
        await landing?.close().catch(() => undefined);
      }
      const home = await visit(context, input.pages.home, 'home', device);
      await home?.close().catch(() => undefined);

      if (input.pages.collection) {
        const col = await visit(context, input.pages.collection, 'collection', device);
        await col?.close().catch(() => undefined);
      }

      if (input.pages.product) {
        const pdp = await visit(context, input.pages.product, 'product', device);
        if (pdp) {
          if (input.platform.platform === 'shopify') {
            await shopifyCartFlow(context, pdp, device);
          } else if (input.pages.cart) {
            await pdp.close().catch(() => undefined);
            const cart = await visit(context, input.pages.cart, 'cart', device);
            // We only add products on Shopify, so this cart is empty: cart checks must not judge it.
            const cartCapture = captures.find((c) => c.pageType === 'cart' && c.device === device);
            if (cartCapture) cartCapture.addedToCart = false;
            await cart?.close().catch(() => undefined);
          } else {
            await pdp.close().catch(() => undefined);
          }
        }
      }
    } finally {
      await context.close().catch(() => undefined);
    }
  }

  async function shopifyCartFlow(
    context: BrowserContext,
    pdp: Page,
    device: Device,
  ): Promise<void> {
    // Product JSON (exact media/variant data) — same session, counts toward the throttle.
    const pdpCapture = captures.find((c) => c.pageType === 'product' && c.device === device);
    let variantId: number | null = null;
    if (input.pages.productHandle) {
      await input.throttle.wait();
      const raw = await fetchProductJson(pdp, input.pages.productHandle);
      const normalized = raw ? toProductSummary(raw) : null;
      if (normalized && pdpCapture) {
        pdpCapture.product = normalized.summary;
        variantId = normalized.firstAvailableVariantId;
      }
    }

    // Drawer detection by clicking the real button.
    let drawerOpened = false;
    /** The drawer capture, or the "no drawer opened" record. */
    let drawerRecord: PageCapture | undefined;
    if (remaining() > 15_000) {
      const click = await clickAddToCartAndDetectDrawer(pdp);
      drawerOpened = click.drawerOpened;
      if (click.clicked && click.drawerOpened) {
        try {
          input.onProgress?.(`Capturing cart drawer on ${device}`);
          const drawer = await capturePage({
            context,
            url: pdp.url(),
            pageType: 'cart_drawer',
            device,
            auditId: input.auditId,
            storeHostname: input.storeHostname,
            storage: input.storage,
            log: input.log,
            deadline,
            existingPage: pdp,
            skipNavigation: true,
          });
          drawer.capture.drawerOpened = true;
          record(drawer.capture, drawer.artifacts);
          drawerRecord = drawer.capture;
        } catch (error) {
          input.log.warn({ err: error }, 'cart drawer capture failed');
        }
      } else if (click.clicked && !click.drawerOpened) {
        // Record the negative result (no drawer, or a redirect to /cart) so cart.type can fail
        // with evidence. When the click never happened there is no marker: cart.type is then
        // not verifiable rather than a guessed fail.
        const neg = captures.find((c) => c.pageType === 'product' && c.device === device);
        if (neg) {
          // Empty scope: drawer checks see no elements (not the product page's), so they can
          // never pass on product-page content when no drawer opened.
          const marker: PageCapture = {
            ...neg,
            pageType: 'cart_drawer',
            drawerOpened: false,
            ...(click.navigated ? { url: pdp.url() } : {}),
            screenshots: { fullPage: null, aboveFold: null },
            scope: { idx: [], text: '' },
          };
          captures.push(marker);
          drawerRecord = marker;
        }
      }
    }

    // Make sure the cart has an item, then capture /cart.
    const cartState = await fetchCartState(pdp);
    // What the click put in the cart: an empty drawer, or "no drawer" after an add that did
    // not happen, says nothing about the store's cart.
    if (drawerRecord && cartState) drawerRecord.cart = cartState;
    let addedToCart: boolean | undefined = cartState ? cartState.itemCount > 0 : undefined;
    if ((cartState?.itemCount ?? 0) === 0 && variantId !== null) {
      await input.throttle.wait();
      addedToCart = await addToCart(pdp, variantId);
    }
    // The cart has been read, so changing the page's selection can no longer affect it.
    if (pdpCapture && remaining() > 10_000) {
      const trial = await tryOneTimePurchase(pdp);
      if (trial) pdpCapture.oneTimeTrial = trial;
    }
    await pdp.close().catch(() => undefined);

    if (input.pages.cart) {
      const cartPage = await visit(context, input.pages.cart, 'cart', device);
      if (cartPage) {
        const state = await fetchCartState(cartPage);
        const cartCapture = captures.find((c) => c.pageType === 'cart' && c.device === device);
        if (cartCapture && state) cartCapture.cart = state;
        if (cartCapture) cartCapture.drawerOpened = drawerOpened;
        if (cartCapture && addedToCart !== undefined) cartCapture.addedToCart = addedToCart;
        await cartPage.close().catch(() => undefined);
      }
    }
  }

  // Merge runtime-detected apps into the platform info.
  const apps = detectApps([...scriptUrls]);
  const merged = new Map(input.platform.detectedApps.map((a) => [a.name, a]));
  for (const a of apps) if (!merged.has(a.name)) merged.set(a.name, a);
  const platform: PlatformInfo = {
    ...input.platform,
    detectedApps: [...merged.values()].slice(0, 100),
  };

  // Theme name from runtime globals if static parsing missed it.
  const themeFromDom = captures.find((c) => c.dom.shopify?.theme?.name)?.dom.shopify?.theme;
  if (platform.platform === 'shopify' && themeFromDom && !platform.shopify?.themeName) {
    platform.shopify = {
      ...platform.shopify,
      themeName: themeFromDom.name,
      themeSchemaName: themeFromDom.schemaName,
      themeSchemaVersion: themeFromDom.schemaVersion,
      themeId: themeFromDom.id,
    };
  }

  return { captures, artifacts, platform, skipped };
}
