import {
  DomSnapshotSchema,
  PageCaptureSchema,
  VIEWPORTS,
  type CartState,
  type Device,
  type PageCapture,
  type PageType,
  type PlatformInfo,
  type ProductSummary,
  type PsiBundle,
} from '@storelens/shared';
import { CheckContext, type CheckContextInput } from '../context';
import { DEFAULT_EXTRACT_OPTIONS } from '../extractor/extract';
import { runDomExtractor } from '../extractor/index';
import { getBrowser } from './browser';

export interface CaptureFixtureOptions {
  pageType: PageType;
  device: Device;
  /** Pretend URL for the page (relative links resolve against it). */
  url?: string;
  /** Extra script URLs to report as loaded (apps are detected by URL; nothing is fetched). */
  scriptUrls?: string[];
  product?: ProductSummary;
  cart?: CartState;
  drawerOpened?: boolean;
  consoleErrors?: PageCapture['consoleErrors'];
}

/**
 * Render fixture HTML in headless Chromium with all network requests blocked, run the real
 * extractor, and return a `PageCapture` (screenshots are null — checks never need pixels).
 */
export async function captureFixture(
  html: string,
  options: CaptureFixtureOptions,
): Promise<PageCapture> {
  const browser = await getBrowser();
  const vp = VIEWPORTS[options.device];
  const url = options.url ?? `https://fixture.test/${options.pageType}`;
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    javaScriptEnabled: true,
  });
  try {
    // Serve the fixture at a real URL so document.location / baseURI behave like production,
    // and block everything else so fixtures can never hit the network.
    await context.route('**/*', (route) => {
      if (route.request().url() === url) {
        void route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
      } else {
        void route.abort('blockedbyclient');
      }
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    if (options.scriptUrls?.length) {
      await page.evaluate((urls) => {
        for (const u of urls) {
          const s = document.createElement('script');
          s.src = u;
          s.setAttribute('data-fixture', 'true');
          s.addEventListener('error', () => undefined);
          document.head.appendChild(s);
        }
      }, options.scriptUrls);
    }
    const raw = await runDomExtractor(page, {
      ...DEFAULT_EXTRACT_OPTIONS,
      keepParagraphs: options.pageType === 'landing',
    });
    const dom = DomSnapshotSchema.parse(raw);
    const capture: PageCapture = {
      pageType: options.pageType,
      device: options.device,
      url,
      finalUrl: url,
      httpStatus: 200,
      loadTimeMs: 0,
      dom,
      screenshots: { fullPage: null, aboveFold: null },
      consoleErrors: options.consoleErrors ?? [],
      resources: {
        requestCount: 1,
        transferBytes: html.length,
        decodedBytes: html.length,
        thirdPartyHosts: [],
        thirdPartyScriptCount: 0,
        firstPartyScriptCount: 0,
        byType: {},
      },
      capturedAt: new Date().toISOString(),
    };
    if (options.product) capture.product = options.product;
    if (options.cart) capture.cart = options.cart;
    if (options.drawerOpened !== undefined) capture.drawerOpened = options.drawerOpened;
    return PageCaptureSchema.parse(capture);
  } finally {
    await context.close();
  }
}

export const SHOPIFY_PLATFORM: PlatformInfo = {
  platform: 'shopify',
  confidence: 1,
  signals: ['fixture'],
  shopify: { themeName: 'Dawn', currency: 'USD' },
  detectedApps: [],
  passwordProtected: false,
  botProtected: false,
};

export const GENERIC_PLATFORM: PlatformInfo = {
  platform: 'other',
  confidence: 0.5,
  signals: ['fixture'],
  detectedApps: [],
  passwordProtected: false,
  botProtected: false,
};

export function buildContext(
  pages: PageCapture[],
  overrides: Partial<Omit<CheckContextInput, 'pages'>> & { psi?: PsiBundle | null } = {},
): CheckContext {
  return new CheckContext({
    store: overrides.store ?? {
      url: 'https://fixture.test',
      domain: 'fixture.test',
      hostname: 'fixture.test',
    },
    platform: overrides.platform ?? SHOPIFY_PLATFORM,
    pages,
    psi: overrides.psi ?? null,
    vars: overrides.vars ?? { themeName: 'Dawn', storeName: 'Fixture Store', currency: 'USD' },
  });
}

/** Capture the same HTML on both devices and build a context. */
export async function contextFor(
  html: string,
  pageType: PageType,
  options: Omit<CaptureFixtureOptions, 'pageType' | 'device'> & {
    devices?: readonly Device[];
    platform?: PlatformInfo;
    psi?: PsiBundle | null;
  } = {},
): Promise<CheckContext> {
  const { devices = ['mobile', 'desktop'], platform, psi, ...rest } = options;
  const pages = await Promise.all(
    devices.map((device) => captureFixture(html, { ...rest, pageType, device })),
  );
  return buildContext(pages, { platform, psi });
}
