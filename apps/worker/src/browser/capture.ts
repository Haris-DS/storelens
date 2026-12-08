import sharp from 'sharp';
import type { BrowserContext, Page, Response } from 'playwright';
import { DEFAULT_EXTRACT_OPTIONS, runDomExtractor } from '@storelens/checks/extractor';
import {
  DomSnapshotSchema,
  LIMITS,
  PageCaptureSchema,
  VIEWPORTS,
  classifyPixelRequest,
  isThirdParty,
  type ConsoleError,
  type Device,
  type DomSnapshot,
  type OverlayReport,
  type PageCapture,
  type PageType,
  type PixelHit,
  type ResourceSummary,
  type StoredImage,
} from '@storelens/shared';
import type { Logger } from 'pino';
import { auditAssetKey, type Storage } from '../services/storage';
import { runAccessibilityScan } from './a11y';
import { detectAtcCover, detectFloating, watchPopups, type PopupWatch } from './overlays';

export interface CapturePageOptions {
  context: BrowserContext;
  url: string;
  pageType: PageType;
  device: Device;
  auditId: string;
  storeHostname: string;
  storage: Storage;
  log: Logger;
  /** Wall-clock deadline for the whole crawl (ms since epoch). */
  deadline: number;
  /** Keep an existing page (e.g. the PDP after clicking add-to-cart) instead of navigating. */
  existingPage?: Page;
  /** Skip navigation (page already shows the state to capture, e.g. an open drawer). */
  skipNavigation?: boolean;
  /**
   * Watch for popups this long after navigation (a shopper's first page in a fresh session),
   * recording them before they are dismissed. 0/undefined = do not watch.
   */
  watchPopupsMs?: number;
  /** Record fixed elements on screen and (product pages) what covers add-to-cart. */
  detectOverlays?: boolean;
}

export interface CaptureArtifacts {
  /** Full-page screenshot PNG at device scale (for evidence crops). */
  fullPagePng: Buffer | null;
  scale: number;
}

export interface CapturedPage {
  capture: PageCapture;
  artifacts: CaptureArtifacts;
  /** The Playwright page, still open, for follow-up actions (cart add, drawer). */
  page: Page;
}

const MAX_SCROLL_PX = 12_000;
const POPUP_CLOSE_SELECTOR =
  '[role="dialog"] [aria-label*="close" i], [role="dialog"] button[class*="close" i], .modal [aria-label*="close" i], .popup [aria-label*="close" i], [class*="popup"] [class*="close" i], [class*="modal"] [class*="close" i], [id*="popup"] [class*="close" i], .needsclick[aria-label*="close" i], .klaviyo-close-form, [data-testid="closeIcon"]';

/** Collects console errors and response sizes for one page lifetime. */
class PageMonitor {
  readonly consoleErrors: ConsoleError[] = [];
  /**
   * HTTP status of the latest main-frame document. Redirect hops come first, so the last one
   * wins; a bot check that reloads into the real page (e.g. Cloudflare's "Just a moment…")
   * leaves the real page's status rather than the challenge's 403/503.
   */
  documentStatus: number | null = null;
  private requestCount = 0;
  private transferBytes = 0;
  private decodedBytes = 0;
  private readonly byType = new Map<string, { count: number; bytes: number }>();
  private readonly thirdPartyHosts = new Set<string>();
  private thirdPartyScripts = 0;
  private firstPartyScripts = 0;
  /** Tracking requests by pixel (proof a tag fired, incl. Shopify sandboxed web pixels). */
  private readonly pixels = new Map<string, { count: number; ids: Set<string> }>();

  constructor(
    page: Page,
    private readonly storeHostname: string,
  ) {
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      this.pushError(msg.text(), msg.location().url || undefined);
    });
    page.on('pageerror', (error) => this.pushError(error.message, undefined));
    page.on('response', (response) => {
      this.recordDocument(page, response);
      void this.record(response);
    });
    // Requests (not responses): beacons are often fire-and-forget and may never be answered.
    page.on('request', (request) => this.recordPixel(request.url()));
  }

  private recordDocument(page: Page, response: Response) {
    try {
      if (response.request().isNavigationRequest() && response.frame() === page.mainFrame())
        this.documentStatus = response.status();
    } catch {
      // service-worker responses have no frame
    }
  }

  private recordPixel(url: string) {
    const hit = classifyPixelRequest(url);
    if (!hit) return;
    const entry = this.pixels.get(hit.key) ?? { count: 0, ids: new Set<string>() };
    entry.count += 1;
    if (hit.id && entry.ids.size < 5) entry.ids.add(hit.id);
    this.pixels.set(hit.key, entry);
  }

  pixelHits(): PixelHit[] {
    return [...this.pixels.entries()].map(([key, v]) => ({
      key,
      count: v.count,
      ids: [...v.ids],
    }));
  }

  private pushError(message: string, source: string | undefined) {
    if (this.consoleErrors.length >= 200) return;
    const thirdParty = source ? isThirdParty(source, this.storeHostname) : false;
    this.consoleErrors.push({
      message: message.slice(0, 1000),
      source: source?.slice(0, 2048),
      thirdParty,
    });
  }

  private async record(response: Response) {
    try {
      const request = response.request();
      const type = request.resourceType();
      const url = response.url();
      this.requestCount += 1;
      let transfer = 0;
      let decoded = 0;
      try {
        const sizes = await request.sizes();
        transfer = sizes.responseBodySize + sizes.responseHeadersSize;
      } catch {
        // some responses (cached/aborted) have no sizes
      }
      try {
        const len = response.headers()['content-length'];
        decoded = len ? Number.parseInt(len, 10) || 0 : transfer;
      } catch {
        decoded = transfer;
      }
      this.transferBytes += Math.max(0, transfer);
      this.decodedBytes += Math.max(0, decoded);
      const entry = this.byType.get(type) ?? { count: 0, bytes: 0 };
      entry.count += 1;
      entry.bytes += Math.max(0, transfer);
      this.byType.set(type, entry);
      if (isThirdParty(url, this.storeHostname)) {
        const host = new URL(url).hostname.toLowerCase();
        this.thirdPartyHosts.add(host);
        if (type === 'script') this.thirdPartyScripts += 1;
      } else if (type === 'script') {
        this.firstPartyScripts += 1;
      }
    } catch {
      // never let accounting break a capture
    }
  }

  summary(): ResourceSummary {
    return {
      requestCount: this.requestCount,
      transferBytes: this.transferBytes,
      decodedBytes: this.decodedBytes,
      thirdPartyHosts: [...this.thirdPartyHosts].slice(0, 500),
      thirdPartyScriptCount: this.thirdPartyScripts,
      firstPartyScriptCount: this.firstPartyScripts,
      byType: Object.fromEntries(this.byType),
    };
  }
}

const monitors = new WeakMap<Page, PageMonitor>();

function monitorFor(page: Page, storeHostname: string): PageMonitor {
  let m = monitors.get(page);
  if (!m) {
    m = new PageMonitor(page, storeHostname);
    monitors.set(page, m);
  }
  return m;
}

/** Scroll through the page to trigger lazy loading, then return to the top. */
async function primeLazyContent(
  page: Page,
  viewportHeight: number,
  deadline: number,
): Promise<void> {
  const height = await page
    .evaluate(() =>
      Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0),
    )
    .catch(() => 0);
  const limit = Math.min(height, MAX_SCROLL_PX);
  for (let y = viewportHeight; y < limit && Date.now() < deadline - 5_000; y += viewportHeight) {
    await page.evaluate((top) => window.scrollTo(0, top), y).catch(() => undefined);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
  await page.waitForTimeout(400);
}

/** Dismiss overlays (newsletter popups, cookie banners) that would cover the screenshot. */
async function dismissPopups(page: Page): Promise<number> {
  let dismissed = 0;
  try {
    await page.keyboard.press('Escape');
    const closers = page.locator(POPUP_CLOSE_SELECTOR);
    const count = Math.min(await closers.count(), 3);
    for (let i = 0; i < count; i += 1) {
      const el = closers.nth(i);
      if (await el.isVisible().catch(() => false)) {
        await el.click({ timeout: 1_500, force: true }).catch(() => undefined);
        dismissed += 1;
      }
    }
    // Large fixed overlays still covering the viewport: hide them (recorded in metrics).
    dismissed += await page
      .evaluate(() => {
        let hidden = 0;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
          const s = getComputedStyle(el);
          if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          const area =
            Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) *
            Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
          const z = Number.parseInt(s.zIndex, 10);
          const isOverlay = area > vw * vh * 0.45 && (Number.isNaN(z) ? false : z >= 100);
          const looksLikeCookieOrPopup =
            /cookie|consent|gdpr|popup|modal|newsletter|subscribe|overlay|backdrop/i.test(
              `${el.className} ${el.id}`,
            );
          if (
            isOverlay &&
            (looksLikeCookieOrPopup ||
              el.getAttribute('role') === 'dialog' ||
              el.getAttribute('aria-modal') === 'true')
          ) {
            el.style.setProperty('display', 'none', 'important');
            hidden += 1;
          }
        }
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        return hidden;
      })
      .catch(() => 0);
  } catch {
    // best effort
  }
  return dismissed;
}

async function screenshotToWebp(
  png: Buffer,
  quality = 80,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const image = sharp(png, { limitInputPixels: 80_000_000 });
  const meta = await image.metadata();
  // WebP max dimension is 16383; downscale very tall full-page shots.
  const maxDim = 16_000;
  const height = meta.height ?? 0;
  const width = meta.width ?? 0;
  const pipeline =
    height > maxDim || width > maxDim
      ? image.resize({
          height: Math.min(height, maxDim),
          width: Math.min(width, maxDim),
          fit: 'inside',
        })
      : image;
  const buffer = await pipeline.webp({ quality }).toBuffer();
  const out = await sharp(buffer).metadata();
  return { buffer, width: out.width ?? width, height: out.height ?? height };
}

/**
 * Capture one page on one device: navigate, settle, dismiss popups, prime lazy content,
 * screenshot (full + above the fold), extract the DOM snapshot, and account for resources.
 */
export async function capturePage(options: CapturePageOptions): Promise<CapturedPage> {
  const { context, url, pageType, device, auditId, storeHostname, storage, log, deadline } =
    options;
  const vp = VIEWPORTS[device];
  const page = options.existingPage ?? (await context.newPage());
  const monitor = monitorFor(page, storeHostname);
  const started = Date.now();
  let httpStatus: number | null = null;

  if (!options.skipNavigation) {
    const remaining = Math.max(5_000, Math.min(30_000, deadline - Date.now()));
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: remaining });
    // Refined below: the page may reload (a solved bot check) before we capture it.
    httpStatus = response?.status() ?? null;
    await page
      .waitForLoadState('load', {
        timeout: Math.min(12_000, Math.max(1_000, deadline - Date.now())),
      })
      .catch(() => undefined);
    await page.waitForTimeout(800);
  }
  const loadTimeMs = Date.now() - started;

  // Mystery-shopper view: what popups interrupt a first-time visitor, before we close them.
  let watch: PopupWatch | undefined;
  if (!options.skipNavigation && options.watchPopupsMs && options.watchPopupsMs > 0) {
    watch = await watchPopups(page, {
      startedAt: started,
      watchMs: options.watchPopupsMs,
      deadline,
      screenshot: async () => {
        const png = await page.screenshot({
          type: 'png',
          clip: { x: 0, y: 0, width: vp.width, height: vp.height },
          timeout: 8_000,
          caret: 'hide',
        });
        const shot = await screenshotToWebp(png, 80);
        const stored = await storage.put(
          auditAssetKey(auditId, 'webp', `${pageType}-${device}-popup`),
          shot.buffer,
          'image/webp',
        );
        return {
          key: stored.key,
          url: stored.url,
          width: shot.width,
          height: shot.height,
          scale: vp.deviceScaleFactor,
        };
      },
    }).catch((error: unknown): PopupWatch => {
      log.warn({ err: error, pageType, device }, 'popup watch failed');
      return { popups: [], watchedMs: 0, firstLookMs: null };
    });
  }

  // Never dismiss overlays when capturing an already-open state (the cart drawer *is* the
  // overlay: Escape / close buttons / overlay hiding would close it before the screenshot).
  const popupsDismissed = options.skipNavigation ? 0 : await dismissPopups(page);
  if (!options.skipNavigation) await primeLazyContent(page, vp.height, deadline);

  // Screenshots: full page first (scrolls internally), then the viewport clip.
  let fullPagePng: Buffer | null = null;
  let fullPage: StoredImage | null = null;
  let aboveFold: StoredImage | null = null;
  try {
    fullPagePng = await page.screenshot({
      fullPage: true,
      type: 'png',
      timeout: 20_000,
      animations: 'disabled',
      caret: 'hide',
    });
    const full = await screenshotToWebp(fullPagePng);
    const stored = await storage.put(
      auditAssetKey(auditId, 'webp', `${pageType}-${device}-full`),
      full.buffer,
      'image/webp',
    );
    fullPage = {
      key: stored.key,
      url: stored.url,
      width: full.width,
      height: full.height,
      scale: vp.deviceScaleFactor,
    };
  } catch (error) {
    log.warn({ err: error, url, pageType, device }, 'full-page screenshot failed');
  }
  try {
    const png = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: vp.width, height: vp.height },
      timeout: 10_000,
      animations: 'disabled',
      caret: 'hide',
    });
    const atf = await screenshotToWebp(png, 85);
    const stored = await storage.put(
      auditAssetKey(auditId, 'webp', `${pageType}-${device}-atf`),
      atf.buffer,
      'image/webp',
    );
    aboveFold = {
      key: stored.key,
      url: stored.url,
      width: atf.width,
      height: atf.height,
      scale: vp.deviceScaleFactor,
    };
  } catch (error) {
    log.warn({ err: error, url, pageType, device }, 'above-the-fold screenshot failed');
  }

  // DOM snapshot (after screenshots so the idx attributes do not affect rendering).
  const rawDom = await runDomExtractor(page, {
    ...DEFAULT_EXTRACT_OPTIONS,
    maxElements: LIMITS.maxElements,
    elementTextChars: LIMITS.elementText,
    bodyTextChars: LIMITS.bodyTextChars,
    htmlBytes: LIMITS.htmlSnapshotBytes,
    keepParagraphs: pageType === 'landing',
  });
  const dom: DomSnapshot = DomSnapshotSchema.parse(rawDom);

  // Accessibility scan on the main mobile pages only (it takes 1–3 s per page).
  const a11y =
    device === 'mobile' &&
    (pageType === 'home' ||
      pageType === 'collection' ||
      pageType === 'product' ||
      pageType === 'landing') &&
    deadline - Date.now() > 25_000
      ? await runAccessibilityScan(page)
      : undefined;

  // Cart drawer: restrict checks to the tagged drawer subtree (its elements and text).
  let scope: { idx: number[]; text: string } | undefined;
  if (pageType === 'cart_drawer') {
    scope = await page
      .evaluate((maxChars) => {
        const root = document.querySelector('[data-sl-drawer]');
        if (!root) return { idx: [] as number[], text: '' };
        const idx = Array.from(root.querySelectorAll('[data-sl-idx]'))
          .concat(root.hasAttribute('data-sl-idx') ? [root] : [])
          .map((n) => Number(n.getAttribute('data-sl-idx')))
          .filter((n) => Number.isFinite(n));
        const text = ((root as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim();
        return { idx, text: text.slice(0, maxChars) };
      }, 20_000)
      .catch(() => ({ idx: [] as number[], text: '' }));
  }

  // Fixed elements left on screen (chat bubbles, sticky bars) and what covers add-to-cart.
  let overlays: OverlayReport | undefined;
  if (watch || (options.detectOverlays && !options.skipNavigation)) {
    const floating = options.detectOverlays ? await detectFloating(page) : [];
    const atcCoveredBy =
      options.detectOverlays && pageType === 'product' ? await detectAtcCover(page) : undefined;
    overlays = {
      // What we actually watched, not what we asked for (a slow page shortens the watch).
      watchedMs: watch?.watchedMs ?? 0,
      ...(watch?.firstLookMs != null ? { firstLookMs: watch.firstLookMs } : {}),
      popups: watch?.popups ?? [],
      floating,
      ...(atcCoveredBy !== undefined ? { atcCoveredBy } : {}),
    };
  }

  const capture: PageCapture = PageCaptureSchema.parse({
    pageType,
    device,
    url,
    finalUrl: page.url(),
    // The document we captured (also for drawer captures on an already-open page).
    httpStatus: monitor.documentStatus ?? httpStatus,
    loadTimeMs,
    dom,
    screenshots: { fullPage, aboveFold },
    consoleErrors: monitor.consoleErrors,
    resources: monitor.summary(),
    pixelHits: monitor.pixelHits(),
    ...(scope ? { scope } : {}),
    ...(a11y ? { a11y } : {}),
    ...(overlays ? { overlays } : {}),
    capturedAt: new Date().toISOString(),
  });
  if (popupsDismissed > 0)
    log.debug({ pageType, device, popupsDismissed }, 'dismissed overlays before capture');

  return { capture, artifacts: { fullPagePng, scale: vp.deviceScaleFactor }, page };
}
