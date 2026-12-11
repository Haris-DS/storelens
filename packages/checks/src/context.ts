import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type {
  Box,
  Device,
  ElementSnapshot,
  Evidence,
  PageCapture,
  PageType,
  PlatformInfo,
  PsiBundle,
} from '@storelens/shared';
import type { FixGuideVars } from '@storelens/shared';
import { emptyCartReason, unusablePageReason } from './lib/page-health';

export interface StoreInfo {
  /** Canonical origin. */
  url: string;
  /** Hostname without www. */
  domain: string;
  hostname: string;
}

/** Attribute the extractor writes on kept elements (mirrors DEFAULT_EXTRACT_OPTIONS.idxAttribute). */
export const IDX_ATTR = 'data-sl-idx';

/** Id of a Shopify Online Store 2.0 page-template section (`shopify-section-template--<n>__<name>`). */
const TEMPLATE_SECTION_ID_RE = /^shopify-section-template--/;

/** Layout containers whose concatenated text should not be matched as a single message. */
export const CONTAINER_TAGS: ReadonlySet<string> = new Set([
  'html',
  'body',
  'main',
  'section',
  'article',
  'header',
  'footer',
  'nav',
  'aside',
  'form',
  'table',
  'tbody',
  'ul',
  'ol',
  'dialog',
]);

/**
 * A captured page with lazy helpers. Wraps a `PageCapture` (ADR-007) and exposes a cheerio
 * root over the serialized HTML plus geometry-aware element queries.
 */
export class PageView {
  private $cache: CheerioAPI | undefined;

  constructor(readonly capture: PageCapture) {}

  get pageType(): PageType {
    return this.capture.pageType;
  }
  get device(): Device {
    return this.capture.device;
  }
  get url(): string {
    return this.capture.finalUrl;
  }
  get dom() {
    return this.capture.dom;
  }
  /** All elements (unscoped) — used for idx lookups; checks use `elements`. */
  private get allElements(): readonly ElementSnapshot[] {
    return this.capture.dom.elements;
  }
  private scopedCache: readonly ElementSnapshot[] | null = null;
  /** Elements visible to checks: the scope (e.g. cart drawer) when set, else the whole page. */
  get elements(): readonly ElementSnapshot[] {
    const scope = this.capture.scope;
    if (!scope) return this.allElements;
    if (!this.scopedCache) {
      const ids = new Set(scope.idx);
      this.scopedCache = this.allElements.filter((e) => ids.has(e.idx));
    }
    return this.scopedCache;
  }
  /** Whether an element is inside the scope (always true without a scope). */
  inScope(el: ElementSnapshot): boolean {
    const scope = this.capture.scope;
    return !scope || scope.idx.includes(el.idx);
  }
  get viewport() {
    return this.capture.dom.viewport;
  }
  get bodyText(): string {
    return this.capture.scope ? this.capture.scope.text : this.capture.dom.bodyText;
  }

  /** cheerio root over the serialized HTML (created on first use). */
  get $(): CheerioAPI {
    if (!this.$cache) this.$cache = cheerio.load(this.capture.dom.html);
    return this.$cache;
  }

  /** Element snapshot for a cheerio node (via the extractor's idx attribute). */
  elementFor(node: { attribs?: Record<string, string> } | undefined): ElementSnapshot | undefined {
    const raw = node?.attribs?.[IDX_ATTR];
    if (raw === undefined) return undefined;
    const idx = Number.parseInt(raw, 10);
    return Number.isFinite(idx) ? this.allElements[idx] : undefined;
  }

  /** Element snapshots matching a CSS selector (via cheerio), in document order. */
  select(selector: string): ElementSnapshot[] {
    const out: ElementSnapshot[] = [];
    try {
      this.$(selector).each((_i, node) => {
        const el = this.elementFor(node as { attribs?: Record<string, string> });
        if (el && this.inScope(el)) out.push(el);
      });
    } catch {
      // invalid selector → no matches
    }
    return out;
  }

  /** Visible element snapshots matching a CSS selector. */
  selectVisible(selector: string): ElementSnapshot[] {
    return this.select(selector).filter((e) => e.visible);
  }

  /** Elements whose class list or id matches the pattern. */
  byClassOrId(pattern: RegExp, { visibleOnly = true } = {}): ElementSnapshot[] {
    return this.elements.filter(
      (e) =>
        (!visibleOnly || e.visible) &&
        (e.classes.some((c) => pattern.test(c)) || (e.id !== undefined && pattern.test(e.id))),
    );
  }

  /**
   * Visible, compact text-bearing elements (not layout containers), most specific first.
   * Use this when matching a sentence such as a shipping note, so that a wrapping `<main>`
   * whose concatenated text also matches does not win.
   */
  textNodes({ maxChars = 240, maxHeight = 400, includeChrome = false } = {}): ElementSnapshot[] {
    return this.elements
      .filter(
        (e) =>
          e.visible &&
          !CONTAINER_TAGS.has(e.tag) &&
          e.text.length > 0 &&
          e.text.length <= maxChars &&
          e.box.h <= maxHeight &&
          (includeChrome || !this.inChrome(e)),
      )
      .sort((a, b) => a.text.length - b.text.length);
  }

  /** Elements whose visible text matches the pattern. */
  byText(pattern: RegExp, { visibleOnly = true, interactiveOnly = false } = {}): ElementSnapshot[] {
    return this.elements.filter(
      (e) =>
        (!visibleOnly || e.visible) &&
        (!interactiveOnly || e.interactive) &&
        e.text !== '' &&
        pattern.test(e.text),
    );
  }

  /** Elements whose text, aria-label, title, alt, or class/id matches the pattern. */
  byAnyLabel(pattern: RegExp, { visibleOnly = true } = {}): ElementSnapshot[] {
    return this.elements.filter(
      (e) =>
        (!visibleOnly || e.visible) &&
        (pattern.test(e.text) ||
          (e.ariaLabel !== undefined && pattern.test(e.ariaLabel)) ||
          (e.title !== undefined && pattern.test(e.title)) ||
          (e.alt !== undefined && pattern.test(e.alt)) ||
          (e.placeholder !== undefined && pattern.test(e.placeholder)) ||
          e.classes.some((c) => pattern.test(c)) ||
          (e.id !== undefined && pattern.test(e.id))),
    );
  }

  /** Links whose href matches the pattern. */
  linksMatching(pattern: RegExp, { visibleOnly = false } = {}): ElementSnapshot[] {
    return this.elements.filter(
      (e) =>
        e.tag === 'a' &&
        e.href !== undefined &&
        pattern.test(e.href) &&
        (!visibleOnly || e.visible),
    );
  }

  /** Whether any external script URL or host matches. */
  hasScript(pattern: RegExp): boolean {
    return (
      this.dom.scriptSrcs.some((s) => pattern.test(s)) ||
      this.dom.scriptHosts.some((h) => pattern.test(h))
    );
  }

  /** Descendants (in the kept set) of an element. */
  descendantsOf(el: ElementSnapshot): ElementSnapshot[] {
    const ids = new Set<number>([el.idx]);
    const out: ElementSnapshot[] = [];
    for (const e of this.elements) {
      if (e.idx === el.idx) continue;
      if (e.parentIdx !== null && ids.has(e.parentIdx)) {
        ids.add(e.idx);
        out.push(e);
      }
    }
    return out;
  }

  /** Ancestors (in the kept set) of an element, nearest first. */
  ancestorsOf(el: ElementSnapshot): ElementSnapshot[] {
    const out: ElementSnapshot[] = [];
    let cur = el.parentIdx;
    while (cur !== null) {
      const parent = this.allElements[cur];
      if (!parent) break;
      out.push(parent);
      cur = parent.parentIdx;
    }
    return out;
  }

  /** The `<footer>`/contentinfo region, if any. */
  footer(): ElementSnapshot | undefined {
    return (
      this.selectVisible('footer, [role="contentinfo"]')[0] ??
      this.byClassOrId(/^footer$|^site-footer$|footer__|shopify-section-footer/)[0]
    );
  }

  /** The `<header>`/banner region, if any. */
  header(): ElementSnapshot | undefined {
    return (
      this.selectVisible('header, [role="banner"]')[0] ??
      this.byClassOrId(/^header$|^site-header$|header__|shopify-section-header/)[0]
    );
  }

  /**
   * Whether an element belongs to site chrome (header, announcement bar, footer, nav) rather
   * than the page's main content. Page-specific checks use this to ignore sitewide messaging.
   */
  inChrome(el: ElementSnapshot): boolean {
    const chromeByTag = (a: ElementSnapshot) =>
      a.tag === 'footer' ||
      a.tag === 'header' ||
      a.tag === 'nav' ||
      a.role === 'contentinfo' ||
      a.role === 'banner' ||
      a.role === 'navigation';
    const chromeByName = (a: ElementSnapshot) =>
      a.classes.some((c) =>
        /^(site-)?(footer|header|announcement|announcement-bar|utility-bar|top-bar)\b|footer__|header__|announcement/i.test(
          c,
        ),
      ) ||
      (a.id !== undefined && /footer|header|announcement/i.test(a.id));
    // Element first, then its ancestors, nearest first.
    const chain = [el, ...this.ancestorsOf(el)];
    // Shopify renders the page template's sections as `shopify-section-template--…`; the site
    // header, footer and announcement bar come from section groups outside them. At or inside a
    // template section, a header/footer-like id or class names page content, such as Dawn's cart
    // footer (`#shopify-section-template--…__cart-footer > #main-cart-footer`), not site chrome.
    const section = chain.findIndex((a) => a.id !== undefined && TEMPLATE_SECTION_ID_RE.test(a.id));
    return chain.some(
      (a, i) => chromeByTag(a) || ((section === -1 || i > section) && chromeByName(a)),
    );
  }

  /** Build an evidence item pointing at an element on this page. */
  evidenceFor(el: ElementSnapshot, note: string, extra?: Partial<Evidence>): Evidence {
    return {
      kind: 'element',
      pageType: this.pageType,
      device: this.device,
      pageUrl: this.url,
      selector: el.selector,
      text: el.text ? el.text.slice(0, 240) : undefined,
      crop: padBox(el.box, 24, this.dom.documentWidth, this.dom.documentHeight),
      note,
      ...extra,
    };
  }

  /** Evidence that something is absent (points at the page/region as a whole). */
  evidenceMissing(note: string, region?: Box): Evidence {
    return {
      kind: 'screenshot',
      pageType: this.pageType,
      device: this.device,
      pageUrl: this.url,
      crop: region ?? { x: 0, y: 0, w: this.viewport.width, h: this.viewport.height },
      note,
    };
  }

  /** Evidence from quoted page text. */
  evidenceText(text: string, note: string): Evidence {
    return {
      kind: 'text',
      pageType: this.pageType,
      device: this.device,
      pageUrl: this.url,
      text: text.slice(0, 240),
      note,
    };
  }

  /** Evidence from a metric. */
  evidenceMetric(
    metric: NonNullable<Evidence['metric']>,
    note: string,
    kind: Evidence['kind'] = 'metric',
  ): Evidence {
    return { kind, pageType: this.pageType, device: this.device, pageUrl: this.url, metric, note };
  }
}

export function padBox(box: Box, pad: number, maxW: number, maxH: number): Box {
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  const right = Math.min(maxW || Number.POSITIVE_INFINITY, box.x + box.w + pad);
  const bottom = Math.min(maxH || Number.POSITIVE_INFINITY, box.y + box.h + pad);
  return { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
}

export interface CheckContextInput {
  store: StoreInfo;
  platform: PlatformInfo;
  pages: PageCapture[];
  psi: PsiBundle | null;
  /** Store-level template variables (themeName, storeName, currency …). */
  vars?: FixGuideVars;
}

/** A capture checks do not see, and why (merchant-facing). */
export interface ExcludedPage {
  capture: PageCapture;
  reason: string;
}

/** Whether checks of a page type read a capture (cart checks read an open drawer too). */
function readBy(pageType: PageType, capture: PageCapture): boolean {
  if (pageType !== 'cart') return capture.pageType === pageType;
  return (
    capture.pageType === 'cart' ||
    (capture.pageType === 'cart_drawer' && capture.drawerOpened !== false)
  );
}

/**
 * Everything a check may look at. Immutable; checks are pure functions over it (ADR-007).
 *
 * Captures that do not show the store's real page (HTTP errors, bot checks, password and
 * "Access denied" pages) are hidden from every accessor and listed in `excludedPages`, so no
 * check can judge them. `withoutEmptyCarts()` also hides carts with nothing in them.
 */
export class CheckContext {
  readonly store: StoreInfo;
  readonly platform: PlatformInfo;
  readonly psi: PsiBundle | null;
  readonly vars: FixGuideVars;
  private readonly views: PageView[] = [];
  /** Captures hidden from checks, with the reason. */
  readonly excludedPages: readonly ExcludedPage[];

  constructor(
    private readonly input: CheckContextInput,
    { hideEmptyCarts = false }: { hideEmptyCarts?: boolean } = {},
  ) {
    this.store = input.store;
    this.platform = input.platform;
    this.psi = input.psi;
    this.vars = input.vars ?? {};
    const excluded: ExcludedPage[] = [];
    for (const capture of input.pages) {
      const reason =
        unusablePageReason(capture) ?? (hideEmptyCarts ? emptyCartReason(capture) : null);
      if (reason === null) this.views.push(new PageView(capture));
      else excluded.push({ capture, reason });
    }
    this.excludedPages = excluded;
  }

  /**
   * The same audit with empty carts hidden too, for checks that judge what a filled cart shows
   * (upsells, totals, express checkout …). Store-wide checks keep seeing empty carts: their
   * console errors and tap targets are still real.
   */
  withoutEmptyCarts(): CheckContext {
    return new CheckContext(this.input, { hideEmptyCarts: true });
  }

  /**
   * Why checks of a page type cannot be verified: every capture of it was hidden (error page,
   * bot check, password page, empty cart). Null when a usable capture exists, or none was taken
   * (checks then report the missing page themselves).
   */
  unverifiableReason(pageType: PageType): string | null {
    if (this.views.some((v) => readBy(pageType, v.capture))) return null;
    const hidden = this.excludedPages.filter((p) => readBy(pageType, p.capture));
    return (hidden.find((p) => p.capture.device === 'mobile') ?? hidden[0])?.reason ?? null;
  }

  get isShopify(): boolean {
    return this.platform.platform === 'shopify';
  }

  get pages(): readonly PageView[] {
    return this.views;
  }

  page(pageType: PageType, device: Device): PageView | undefined {
    return this.views.find((v) => v.pageType === pageType && v.device === device);
  }

  pagesOf(pageType: PageType): PageView[] {
    return this.views.filter((v) => v.pageType === pageType);
  }

  /** Prefer the mobile capture, fall back to desktop. */
  anyPage(pageType: PageType): PageView | undefined {
    return this.page(pageType, 'mobile') ?? this.page(pageType, 'desktop');
  }

  /** Product summary from Shopify product JSON, when captured. */
  get product() {
    return this.pagesOf('product').find((p) => p.capture.product)?.capture.product;
  }

  /** Whether any captured page loads a script matching the pattern. */
  anyPageHasScript(pattern: RegExp): boolean {
    return this.views.some((v) => v.hasScript(pattern));
  }

  /** Detected apps in a category. */
  appsIn(category: PlatformInfo['detectedApps'][number]['category']) {
    return this.platform.detectedApps.filter((a) => a.category === category);
  }
}
