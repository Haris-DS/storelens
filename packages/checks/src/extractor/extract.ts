/**
 * In-browser DOM extractor (ADR-007).
 *
 * `extractDomSnapshot` is serialized by Playwright (`page.evaluate(extractDomSnapshot, opts)`)
 * and executed inside the page. It therefore MUST be fully self-contained: no references to
 * module-scope values, imports or helpers outside the function body. Types are erased and are
 * safe to import.
 *
 * The function also tags every kept element with `data-sl-idx="<idx>"` before serializing the
 * HTML so checks can correlate cheerio query results with element geometry.
 */
import type { DomSnapshot, ElementSnapshot } from '@storelens/shared';

export interface ExtractOptions {
  /** Max elements kept in the snapshot. */
  maxElements: number;
  /** Max characters of visible text kept per element. */
  elementTextChars: number;
  /** Max characters of body text. */
  bodyTextChars: number;
  /** Max bytes of serialized HTML. */
  htmlBytes: number;
  /** Max JSON-LD blocks. */
  maxJsonLd: number;
  /** Attribute written on kept elements for cheerio correlation. */
  idxAttribute: string;
  /**
   * Also keep long text blocks (paragraphs, list items). Only for pasted landing pages, where
   * readability is assessed; other pages keep the short-leaf rule so existing checks are stable.
   */
  keepParagraphs?: boolean;
}

export const DEFAULT_EXTRACT_OPTIONS: ExtractOptions = {
  maxElements: 2000,
  elementTextChars: 200,
  bodyTextChars: 20_000,
  htmlBytes: 1_500_000,
  maxJsonLd: 50,
  idxAttribute: 'data-sl-idx',
};

export function extractDomSnapshot(opts: ExtractOptions): DomSnapshot {
  // ---- helpers (must stay inside the function) ----------------------------------------
  const KEYWORD_RE =
    /price|compare|sale|discount|badge|label|tag|review|rating|star|stock|inventory|countdown|timer|urgency|shipping|delivery|return|refund|guarantee|warranty|trust|secure|payment|pay|upsell|cross-?sell|recommend|related|complementary|bundle|volume|quantity|qty|variant|swatch|option|cart|drawer|minidrawer|announcement|promo|banner|search|filter|facet|sort|quick|wishlist|gift|wrap|sticky|fixed|atc|add-to-cart|buy|checkout|express|shop-?pay|klarna|afterpay|sezzle|affirm|chat|contact|phone|email|newsletter|footer|header|nav|menu|breadcrumb|hero|slideshow|gallery|media|thumbnail|zoom|video|description|accordion|tab|collapsible|faq|testimonial|press|logo|usp|benefit|feature|icon|free/i;

  const INTERACTIVE_SELECTOR =
    'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [onclick], [tabindex]:not([tabindex="-1"])';

  const STRUCTURAL_SELECTOR =
    'header, nav, footer, main, aside, form, h1, h2, h3, h4, h5, h6, img, picture, video, iframe, [role="banner"], [role="navigation"], [role="contentinfo"], [role="search"], [role="dialog"], [role="alert"], [role="status"], dialog, details, s, del, strike, time, [itemprop], [data-section-type], [data-section-id], [id^="shopify-section"], shopify-payment-button, shopify-accelerated-checkout, shop-pay-wallet-button, .shopify-payment-button, [data-shopify]';

  const collapse = (s: string | null | undefined, max: number): string => {
    const t = (s ?? '').replace(/\s+/g, ' ').trim();
    return t.length > max ? t.slice(0, max) : t;
  };

  const win = window;
  const doc = document;

  // Make geometry relative to the document top-left regardless of scroll position.
  const scrollX = win.scrollX || doc.documentElement.scrollLeft || 0;
  const scrollY = win.scrollY || doc.documentElement.scrollTop || 0;
  const viewport = { width: win.innerWidth, height: win.innerHeight };

  const styleCache = new Map<Element, CSSStyleDeclaration>();
  const style = (el: Element): CSSStyleDeclaration => {
    let s = styleCache.get(el);
    if (!s) {
      s = win.getComputedStyle(el);
      styleCache.set(el, s);
    }
    return s;
  };

  const fixedCache = new Map<Element, boolean>();
  const hasFixedAncestor = (el: Element): boolean => {
    let node: Element | null = el;
    const path: Element[] = [];
    let result = false;
    while (node && node !== doc.documentElement) {
      const cached = fixedCache.get(node);
      if (cached !== undefined) {
        result = cached;
        break;
      }
      path.push(node);
      const pos = style(node).position;
      if (pos === 'fixed' || pos === 'sticky') {
        result = true;
        break;
      }
      node = node.parentElement;
    }
    for (const p of path) fixedCache.set(p, result);
    return result;
  };

  const inClosedDetails = (el: Element): boolean => {
    let node: Element | null = el;
    while (node) {
      const details: Element | null = node.parentElement?.closest('details') ?? null;
      if (!details) return false;
      if (!(details as HTMLDetailsElement).open) {
        // Content of a closed <details> is hidden unless it is (inside) the <summary>.
        const summary = details.querySelector(':scope > summary');
        if (!summary || !summary.contains(el)) return true;
      }
      node = details;
    }
    return false;
  };

  const isVisible = (el: Element, rect: DOMRect): boolean => {
    if (rect.width <= 0 || rect.height <= 0) return false;
    const s = style(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse')
      return false;
    if (Number.parseFloat(s.opacity) === 0) return false;
    // Elements positioned far off-screen (common hiding technique).
    if (rect.right + scrollX < -50 || rect.bottom + scrollY < -50) return false;
    if (el.closest('[hidden]')) return false;
    // Closed <details> content keeps a layout box (content-visibility: hidden) but is not shown.
    if (inClosedDetails(el)) return false;
    const cv = (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility;
    if (typeof cv === 'function') {
      try {
        if (
          !cv.call(el, {
            contentVisibilityAuto: true,
            opacityProperty: true,
            visibilityProperty: true,
          })
        )
          return false;
      } catch {
        // older engines: ignore
      }
    }
    return true;
  };

  const cssEscape = (v: string): string =>
    typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : v.replace(/([^\w-])/g, '\\$1');

  // Always read ids via getAttribute: `form.id` can be shadowed by a control named "id"
  // (every Shopify product form has `<input name="id">`).
  const idOf = (el: Element): string => el.getAttribute('id') ?? '';
  const classOf = (el: Element): string => el.getAttribute('class') ?? '';

  const uniqueSelector = (el: Element): string => {
    const elId = idOf(el);
    if (elId && doc.querySelectorAll(`#${cssEscape(elId)}`).length === 1) {
      return `#${cssEscape(elId)}`;
    }
    const parts: string[] = [];
    let node: Element | null = el;
    let depth = 0;
    while (node && node.nodeType === 1 && node !== doc.documentElement && depth < 12) {
      let part = node.tagName.toLowerCase();
      const nodeId = idOf(node);
      if (nodeId && doc.querySelectorAll(`#${cssEscape(nodeId)}`).length === 1) {
        parts.unshift(`#${cssEscape(nodeId)}`);
        break;
      }
      const parent: Element | null = node.parentElement;
      if (parent) {
        const tagName = node.tagName;
        const sameTag = Array.from(parent.children).filter((c: Element) => c.tagName === tagName);
        if (sameTag.length > 1) {
          part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
        }
      }
      parts.unshift(part);
      node = parent;
      depth += 1;
    }
    return parts.join(' > ');
  };

  const interactiveTest = (el: Element): boolean => {
    try {
      return el.matches(INTERACTIVE_SELECTOR);
    } catch {
      return false;
    }
  };

  // ---- candidate selection -----------------------------------------------------------
  // Priority: 0 = always keep, higher = drop first when over budget.
  type Candidate = { el: Element; priority: number };
  const candidates: Candidate[] = [];
  const seen = new Set<Element>();
  const add = (el: Element, priority: number) => {
    if (seen.has(el)) return;
    if (el.closest('script, style, noscript, template, svg')) return;
    seen.add(el);
    candidates.push({ el, priority });
  };

  for (const el of Array.from(doc.querySelectorAll(INTERACTIVE_SELECTOR))) add(el, 1);
  for (const el of Array.from(doc.querySelectorAll(STRUCTURAL_SELECTOR))) {
    const tag = el.tagName.toLowerCase();
    add(el, tag === 'img' || tag === 'picture' ? 3 : 1);
  }

  // Elements whose class/id/data-attributes mention CRO keywords, and short text leaves.
  const all = doc.body
    ? doc.body.getElementsByTagName('*')
    : ([] as unknown as HTMLCollectionOf<Element>);
  const total = all.length;
  for (let i = 0; i < total; i += 1) {
    const el = all[i] as Element;
    if (seen.has(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'noscript' ||
      tag === 'template' ||
      tag === 'svg' ||
      tag === 'path'
    )
      continue;
    const cls = classOf(el);
    const elId = idOf(el);
    let keywordHit = KEYWORD_RE.test(cls) || (elId ? KEYWORD_RE.test(elId) : false);
    if (!keywordHit) {
      for (const attr of Array.from(el.attributes)) {
        if (
          attr.name.startsWith('data-') &&
          (KEYWORD_RE.test(attr.name) || KEYWORD_RE.test(attr.value))
        ) {
          keywordHit = true;
          break;
        }
      }
    }
    if (keywordHit) {
      add(el, 2);
      continue;
    }
    // Short text leaves (prices, labels, badges) — only direct text nodes.
    let direct = '';
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) direct += child.nodeValue ?? '';
    }
    direct = direct.trim();
    if (direct && direct.length <= 80 && el.children.length <= 2) add(el, 4);
    else if (opts.keepParagraphs && (tag === 'p' || tag === 'li') && direct.length > 80) add(el, 5);
  }

  // Fixed/sticky elements anywhere (sticky bars, drawers, chat widgets).
  for (let i = 0; i < total; i += 1) {
    const el = all[i] as Element;
    if (seen.has(el)) continue;
    const pos = style(el).position;
    if (pos === 'fixed' || pos === 'sticky') add(el, 1);
  }

  // Enforce the budget: keep lowest priority numbers first, then restore document order.
  const indexOf = new Map<Element, number>();
  for (let i = 0; i < total; i += 1) indexOf.set(all[i] as Element, i);
  candidates.sort(
    (a, b) => a.priority - b.priority || (indexOf.get(a.el) ?? 0) - (indexOf.get(b.el) ?? 0),
  );
  const kept = candidates.slice(0, opts.maxElements).map((c) => c.el);
  kept.sort((a, b) => (indexOf.get(a) ?? -1) - (indexOf.get(b) ?? -1));

  const keptIndex = new Map<Element, number>();
  kept.forEach((el, i) => keptIndex.set(el, i));

  const nearestKeptAncestor = (el: Element): number | null => {
    let node = el.parentElement;
    while (node) {
      const idx = keptIndex.get(node);
      if (idx !== undefined) return idx;
      node = node.parentElement;
    }
    return null;
  };

  // ---- element snapshots ------------------------------------------------------------
  const KEEP_ATTRS = new Set([
    'action',
    'method',
    'itemprop',
    'itemtype',
    'rel',
    'target',
    'for',
    'loading',
    'srcset',
    'sizes',
    'aria-hidden',
    'aria-expanded',
    'aria-controls',
    'aria-current',
    'aria-disabled',
    'aria-live',
    'autocomplete',
    'inputmode',
    'tabindex',
  ]);

  const elements: ElementSnapshot[] = kept.map((el, idx) => {
    el.setAttribute(opts.idxAttribute, String(idx));
    const rect = el.getBoundingClientRect();
    const box = {
      x: Math.round(rect.left + scrollX),
      y: Math.round(rect.top + scrollY),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    };
    const s = style(el);
    const visible = isVisible(el, rect);
    const aboveFold =
      visible &&
      rect.top < viewport.height &&
      rect.bottom > 0 &&
      rect.left < viewport.width &&
      rect.right > 0;
    const tag = el.tagName.toLowerCase();
    const attrs: Record<string, string> = {};
    for (const attr of Array.from(el.attributes)) {
      if (attr.name === opts.idxAttribute) continue;
      if (attr.name.startsWith('data-') || KEEP_ATTRS.has(attr.name)) {
        attrs[attr.name.slice(0, 100)] = attr.value.slice(0, 500);
      }
    }
    const htmlEl = el as HTMLElement;
    const text = collapse(
      tag === 'input' || tag === 'textarea'
        ? (el as HTMLInputElement).value
        : (htmlEl.innerText ?? el.textContent),
      opts.elementTextChars,
    );
    const zRaw = s.zIndex;
    const z = zRaw && zRaw !== 'auto' ? Number.parseInt(zRaw, 10) : null;
    const fontSize = Number.parseFloat(s.fontSize);
    const position = (['static', 'relative', 'absolute', 'fixed', 'sticky'] as const).includes(
      s.position as 'static',
    )
      ? (s.position as ElementSnapshot['position'])
      : 'static';

    const snap: ElementSnapshot = {
      idx,
      parentIdx: nearestKeptAncestor(el),
      tag: tag.slice(0, 32),
      classes: classOf(el)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 50)
        .map((c) => c.slice(0, 100)),
      text,
      attrs,
      box,
      visible,
      aboveFold,
      position,
      fixedAncestor: hasFixedAncestor(el),
      zIndex: z !== null && Number.isFinite(z) ? z : null,
      fontSizePx: Number.isFinite(fontSize) ? Math.round(fontSize * 10) / 10 : null,
      selector: uniqueSelector(el).slice(0, 1000),
      interactive: interactiveTest(el),
    };
    if (s.textDecorationLine.includes('line-through')) snap.struck = true;
    const ownId = idOf(el);
    if (ownId) snap.id = ownId.slice(0, 200);
    const role = el.getAttribute('role');
    if (role) snap.role = role.slice(0, 50);
    const type = el.getAttribute('type');
    if (type) snap.type = type.slice(0, 50);
    const name = el.getAttribute('name');
    if (name) snap.name = name.slice(0, 200);
    const href = el.getAttribute('href');
    if (href) snap.href = href.slice(0, 2048);
    const src =
      el.getAttribute('src') ?? (tag === 'img' ? (el as HTMLImageElement).currentSrc : null);
    if (src) snap.src = src.slice(0, 2048);
    const alt = el.getAttribute('alt');
    if (alt !== null) snap.alt = alt.slice(0, 500);
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel) snap.ariaLabel = ariaLabel.slice(0, 500);
    const placeholder = el.getAttribute('placeholder');
    if (placeholder) snap.placeholder = placeholder.slice(0, 200);
    const title = el.getAttribute('title');
    if (title) snap.title = title.slice(0, 500);
    if ('disabled' in el && typeof (el as HTMLButtonElement).disabled === 'boolean') {
      snap.disabled =
        (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true';
    }
    if (
      tag === 'input' &&
      ((el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio')
    ) {
      snap.checked = (el as HTMLInputElement).checked;
    }
    if (tag === 'input' || tag === 'option' || tag === 'button') {
      const v = (el as HTMLInputElement).value;
      if (v) snap.value = String(v).slice(0, 200);
    }
    if (tag === 'select') {
      snap.selectOptions = Array.from((el as HTMLSelectElement).options)
        .slice(0, 50)
        .map((o) => ({
          text: collapse(o.text, 100),
          value: o.value.slice(0, 100),
          disabled: o.disabled,
        }));
    }
    if (tag === 'img') {
      const img = el as HTMLImageElement;
      if (img.naturalWidth) snap.naturalWidth = img.naturalWidth;
      if (img.naturalHeight) snap.naturalHeight = img.naturalHeight;
    }
    return snap;
  });

  // ---- headings ---------------------------------------------------------------------
  const headings = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'))
    .slice(0, 500)
    .map((h) => ({
      level: Number.parseInt(h.tagName.slice(1), 10),
      text: collapse((h as HTMLElement).innerText ?? h.textContent, opts.elementTextChars),
      idx: keptIndex.get(h) ?? null,
    }));

  // ---- scripts / styles / images ----------------------------------------------------
  const scriptSrcSet = new Set<string>();
  let inlineScriptCount = 0;
  for (const s of Array.from(doc.scripts)) {
    if (s.src) scriptSrcSet.add(s.src.slice(0, 2048));
    else if (s.type === '' || /javascript|module/i.test(s.type)) inlineScriptCount += 1;
  }
  const scriptSrcs = Array.from(scriptSrcSet).slice(0, 500);
  const scriptHosts = Array.from(
    new Set(
      scriptSrcs
        .map((u) => {
          try {
            return new URL(u, doc.baseURI).hostname.toLowerCase();
          } catch {
            return '';
          }
        })
        .filter(Boolean),
    ),
  ).slice(0, 500);
  const stylesheetCount = doc.querySelectorAll('link[rel~="stylesheet"], style').length;
  const imageCount = doc.images.length;

  // ---- JSON-LD / meta / Shopify globals ----------------------------------------------
  const jsonLd: unknown[] = [];
  for (const s of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    if (jsonLd.length >= opts.maxJsonLd) break;
    try {
      const txt = s.textContent ?? '';
      if (txt.length > 200_000) continue;
      jsonLd.push(JSON.parse(txt));
    } catch {
      // ignore malformed blocks
    }
  }

  const meta: Record<string, string> = {};
  for (const m of Array.from(doc.querySelectorAll('meta'))) {
    const key =
      m.getAttribute('name') ?? m.getAttribute('property') ?? m.getAttribute('http-equiv');
    const content = m.getAttribute('content');
    if (key && content && Object.keys(meta).length < 100)
      meta[key.slice(0, 200)] = content.slice(0, 2000);
  }

  let shopify: DomSnapshot['shopify'];
  try {
    const w = win as unknown as {
      Shopify?: {
        shop?: string;
        currency?: { active?: string };
        country?: string;
        locale?: string;
        theme?: {
          id?: number;
          name?: string;
          schema_name?: string;
          schema_version?: string;
          role?: string;
        };
      };
      ShopifyAnalytics?: { meta?: { page?: { pageType?: string }; product?: { id?: number } } };
    };
    if (w.Shopify && typeof w.Shopify === 'object') {
      shopify = {};
      if (typeof w.Shopify.shop === 'string') shopify.shop = w.Shopify.shop.slice(0, 200);
      if (w.Shopify.currency?.active)
        shopify.currency = String(w.Shopify.currency.active).slice(0, 10);
      if (typeof w.Shopify.country === 'string') shopify.country = w.Shopify.country.slice(0, 10);
      if (typeof w.Shopify.locale === 'string') shopify.locale = w.Shopify.locale.slice(0, 20);
      const t = w.Shopify.theme;
      if (t && typeof t === 'object') {
        shopify.theme = {};
        if (typeof t.id === 'number') shopify.theme.id = t.id;
        if (typeof t.name === 'string') shopify.theme.name = t.name.slice(0, 200);
        if (typeof t.schema_name === 'string')
          shopify.theme.schemaName = t.schema_name.slice(0, 200);
        if (typeof t.schema_version === 'string')
          shopify.theme.schemaVersion = t.schema_version.slice(0, 50);
        if (typeof t.role === 'string') shopify.theme.role = t.role.slice(0, 50);
      }
      const pageType = w.ShopifyAnalytics?.meta?.page?.pageType;
      if (typeof pageType === 'string') shopify.pageType = pageType.slice(0, 50);
      const productId = w.ShopifyAnalytics?.meta?.product?.id;
      if (typeof productId === 'number') shopify.productId = productId;
    }
  } catch {
    shopify = undefined;
  }

  // ---- HTML serialization (after tagging elements) ------------------------------------
  const clone = doc.documentElement.cloneNode(true) as HTMLElement;
  for (const el of Array.from(clone.querySelectorAll('script, style, noscript, template')))
    el.remove();
  for (const svg of Array.from(clone.querySelectorAll('svg'))) {
    // Keep the <svg> element (class/aria-label carry meaning) and any <use href>, drop paths.
    for (const child of Array.from(svg.children)) {
      if (child.tagName.toLowerCase() !== 'use' && child.tagName.toLowerCase() !== 'title')
        child.remove();
    }
  }
  const walker = doc.createTreeWalker(clone, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const c of comments) c.parentNode?.removeChild(c);
  let html = clone.outerHTML;
  const htmlTruncated = html.length > opts.htmlBytes;
  if (htmlTruncated) html = html.slice(0, opts.htmlBytes);

  const bodyTextRaw = doc.body ? (doc.body.innerText ?? doc.body.textContent ?? '') : '';
  const bodyText = collapse(bodyTextRaw, opts.bodyTextChars);

  const hasProductForm =
    doc.querySelector(
      'form[action*="/cart/add"], form[action$="/cart/add"], product-form, form[data-type="add-to-cart-form"]',
    ) !== null;

  const snapshot: DomSnapshot = {
    url: doc.location.href,
    title: collapse(doc.title, 500),
    viewport,
    documentHeight: Math.max(
      doc.documentElement.scrollHeight,
      doc.body ? doc.body.scrollHeight : 0,
    ),
    documentWidth: Math.max(doc.documentElement.scrollWidth, doc.body ? doc.body.scrollWidth : 0),
    html,
    htmlTruncated,
    bodyText,
    elements,
    headings,
    scriptHosts,
    scriptSrcs,
    inlineScriptCount,
    stylesheetCount,
    imageCount,
    jsonLd,
    meta,
    hasProductForm,
    extractedAt: new Date().toISOString(),
  };
  const lang = doc.documentElement.getAttribute('lang');
  if (lang) snapshot.lang = lang.slice(0, 20);
  if (shopify) snapshot.shopify = shopify;
  return snapshot;
}
