import type { Page } from 'playwright';
import type {
  FloatingElement,
  OverlayReport,
  PopupObservation,
  StoredImage,
} from '@storelens/shared';

/**
 * Popup / overlay observation, the "mystery shopper" view of interruptions: what a first-time
 * mobile visitor sees in the first seconds (newsletter, discount, cookie, age or country popups),
 * what stays fixed on screen afterwards (chat bubbles, sticky bars) and whether any of it
 * covers the add-to-cart button. Runs in the page; read-only (never submits a form).
 */

type RawPopup = Omit<PopupObservation, 'appearedAfterMs' | 'screenshot'> & { sig: string };

/** In-page: visible popups/modals right now. Kept self-contained (serialised to the page). */
function detectPopupsInPage(): RawPopup[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const out: Array<RawPopup> = [];
  const visible = (el: Element) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return null;
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    return w * h > 0 ? { r, area: w * h } : null;
  };
  const isFixed = (el: Element) => getComputedStyle(el).position === 'fixed';
  const all = Array.from(document.body.querySelectorAll('*'));
  for (const el of all) {
    if (!isFixed(el)) continue;
    // Top-level fixed elements only (a fixed child of a fixed wrapper is the same popup).
    let p = el.parentElement;
    let nested = false;
    while (p && p !== document.body) {
      if (isFixed(p)) {
        nested = true;
        break;
      }
      p = p.parentElement;
    }
    if (nested) continue;
    const v = visible(el);
    if (!v) continue;
    const meta = `${el.tagName} ${typeof el.className === 'string' ? el.className : ''} ${el.id}`;
    if (/header|announcement|navigation|\bnav\b|cart-drawer|drawer/i.test(meta)) continue;
    // Content box: union of visible content inside (the backdrop itself is not content).
    let left = vw;
    let top = vh;
    let right = 0;
    let bottom = 0;
    for (const c of Array.from(
      el.querySelectorAll('input,button,a,img,picture,h1,h2,h3,h4,p,span,label,iframe'),
    )) {
      const cv = visible(c);
      if (!cv) continue;
      if (c.tagName === 'SPAN' && !(c.textContent ?? '').trim()) continue;
      left = Math.min(left, Math.max(0, cv.r.left));
      top = Math.min(top, Math.max(0, cv.r.top));
      right = Math.max(right, Math.min(vw, cv.r.right));
      bottom = Math.max(bottom, Math.min(vh, cv.r.bottom));
    }
    if (el.tagName === 'IFRAME') {
      left = Math.max(0, v.r.left);
      top = Math.max(0, v.r.top);
      right = Math.min(vw, v.r.right);
      bottom = Math.min(vh, v.r.bottom);
    }
    if (right <= left || bottom <= top) continue;
    const coverage = ((right - left) * (bottom - top)) / (vw * vh);
    const dialog =
      el.getAttribute('role') === 'dialog' ||
      el.getAttribute('aria-modal') === 'true' ||
      !!el.querySelector('[role="dialog"],[aria-modal="true"]');
    if (coverage < 0.2 && !(dialog && coverage >= 0.1)) continue;
    const text = ((el as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim();
    // A sticky add-to-cart bar or a small chat panel is not a popup.
    if (/add to (cart|bag|basket)/i.test(text) && coverage < 0.5) continue;
    const hasEmailInput = !!el.querySelector(
      'input[type="email"], input[name*="email" i], input[placeholder*="email" i]',
    );
    const hasOffer =
      /\d+\s?%|\boff\b|discount|free (gift|shipping|delivery)|coupon|promo|code|save \$?\d|spin|win/i.test(
        text,
      );
    const lower = `${meta} ${text}`.toLowerCase();
    const kind: RawPopup['kind'] = /cookie|consent|gdpr|privacy preferences/.test(lower)
      ? 'cookie'
      : /verify your age|are you (over|of legal)|\b(18|21)\+|age verification/.test(lower)
        ? 'age_gate'
        : /ship(ping)? to|select (your )?(country|region)|choose (your )?(country|region)|currency|language|location|you are (in|visiting from)|your country/.test(
              lower,
            ) && !hasEmailInput
          ? 'geo'
          : hasEmailInput && hasOffer
            ? 'discount'
            : hasEmailInput
              ? 'newsletter'
              : hasOffer
                ? 'discount'
                : 'other';
    let close: { w: number; h: number } | null = null;
    for (const c of Array.from(el.querySelectorAll('button,a,[role="button"],span,div,svg'))) {
      const label = `${c.getAttribute('aria-label') ?? ''} ${typeof c.className === 'string' ? c.className : ''} ${c.id}`;
      const t = (c.textContent ?? '').trim();
      if (
        /close|dismiss/i.test(label) ||
        /^(×|✕|✖|x|close|no,? thanks.*|not now|maybe later)$/i.test(t)
      ) {
        const cv = visible(c);
        if (cv) {
          close = { w: Math.round(cv.r.width), h: Math.round(cv.r.height) };
          break;
        }
      }
    }
    const htmlS = getComputedStyle(document.documentElement);
    const bodyS = getComputedStyle(document.body);
    out.push({
      sig: `${el.tagName}#${el.id}.${typeof el.className === 'string' ? el.className.slice(0, 60) : ''}`,
      kind,
      coverage: Math.round(Math.min(1, coverage) * 100) / 100,
      hasEmailInput,
      hasOffer,
      text: text.slice(0, 240),
      close,
      locksScroll: htmlS.overflow === 'hidden' || bodyS.overflow === 'hidden',
      box: {
        x: Math.round(left),
        y: Math.round(top),
        w: Math.round(right - left),
        h: Math.round(bottom - top),
      },
    });
  }
  return out.slice(0, 5);
}

/** In-page: small elements fixed on screen (chat bubbles, sticky bars, cookie bars). */
function detectFloatingInPage(): FloatingElement[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const out: FloatingElement[] = [];
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') continue;
    if (Number(s.opacity) < 0.05) continue;
    let p = el.parentElement;
    let nested = false;
    while (p && p !== document.body) {
      if (getComputedStyle(p).position === 'fixed') {
        nested = true;
        break;
      }
      p = p.parentElement;
    }
    if (nested) continue;
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    if (w * h <= 64 || (w * h) / (vw * vh) > 0.35) continue;
    const meta = `${el.tagName} ${typeof el.className === 'string' ? el.className : ''} ${el.id} ${el.getAttribute('src') ?? ''} ${el.getAttribute('title') ?? ''}`;
    if (/^(HEADER)|header|announcement|\bnav\b|navigation/i.test(meta) && r.top < vh * 0.2)
      continue;
    const text = ((el as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim();
    const kind: FloatingElement['kind'] =
      /intercom|tidio|gorgias|zendesk|zdassets|livechat|crisp|drift|tawk|chat|messenger|whatsapp|reamaze|richpanel|gladly|inbox|helpdesk|support-widget/i.test(
        meta,
      )
        ? 'chat'
        : /cookie|consent|gdpr/i.test(`${meta} ${text}`)
          ? 'cookie_bar'
          : r.width > vw * 0.6
            ? 'sticky_bar'
            : 'other';
    out.push({
      kind,
      label: (text || el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase()).slice(
        0,
        80,
      ),
      box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(w), h: Math.round(h) },
    });
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * In-page: scroll the add-to-cart button into view (centre, then bottom of the screen where
 * chat bubbles sit) and report the fixed element covering it, if any.
 */
function atcCoverInPage(): { kind: FloatingElement['kind']; label: string } | null | undefined {
  // First visible add-to-cart control (themes often keep hidden copies for other variants).
  const shown = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
  };
  const bySelector = Array.from(
    document.querySelectorAll<HTMLElement>(
      'form[action*="/cart/add"] [type="submit"], form[action*="/cart/add"] button[name="add"], button[name="add"], [data-add-to-cart], [id*="AddToCart" i], [class*="add-to-cart" i]',
    ),
  );
  const byText = Array.from(
    document.querySelectorAll<HTMLElement>('button, [role="button"]'),
  ).filter((el) => /^\s*(add to (cart|bag|basket)|buy now)\b/i.test(el.innerText || ''));
  const btn = [...bySelector, ...byText].find(shown);
  if (!btn) return undefined;
  const classify = (el: Element) => {
    const meta = `${typeof el.className === 'string' ? el.className : ''} ${el.id} ${el.getAttribute('src') ?? ''}`;
    const text = ((el as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim();
    const kind: FloatingElement['kind'] =
      /intercom|tidio|gorgias|zendesk|zdassets|livechat|crisp|drift|tawk|chat|messenger|whatsapp|reamaze|richpanel|gladly|inbox/i.test(
        meta,
      )
        ? 'chat'
        : /cookie|consent|gdpr/i.test(`${meta} ${text}`)
          ? 'cookie_bar'
          : 'other';
    return { kind, label: (text || el.id || el.tagName.toLowerCase()).slice(0, 80) };
  };
  const fixedAncestor = (el: Element | null): Element | null => {
    let e = el;
    let found: Element | null = null;
    while (e && e !== document.body) {
      if (getComputedStyle(e).position === 'fixed') found = e;
      e = e.parentElement;
    }
    return found;
  };
  for (const block of ['center', 'end'] as const) {
    btn.scrollIntoView({ block, inline: 'nearest' });
    const r = btn.getBoundingClientRect();
    const points: Array<[number, number]> = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 6, r.top + r.height / 2],
      [r.right - 6, r.top + r.height / 2],
    ];
    for (const [x, y] of points) {
      if (y < 0 || y >= window.innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (!top || btn.contains(top) || top.contains(btn)) continue;
      const fixed = fixedAncestor(top);
      // Our own sticky add-to-cart bar is not a blocker.
      if (fixed && !/add to (cart|bag|basket)/i.test((fixed as HTMLElement).innerText || ''))
        return classify(fixed);
    }
  }
  return null;
}

/**
 * The worker runs through tsx (esbuild), which wraps named functions in a `__name(...)` helper.
 * Functions serialised into the page carry those calls but not the helper, so every detector
 * would throw `__name is not defined`. Define a no-op helper in the page first (a string is
 * not transformed), then run the detector.
 */
export const NAME_SHIM = 'globalThis.__name = globalThis.__name || ((f) => f)';

async function inPage<T>(page: Page, fn: () => T, fallback: T): Promise<T> {
  await page.evaluate(NAME_SHIM).catch(() => undefined);
  return page.evaluate(fn).catch(() => fallback);
}

export interface WatchPopupsOptions {
  /** Navigation start (ms since epoch) for appearedAfterMs. */
  startedAt: number;
  /** Watch until this long after navigation start. */
  watchMs: number;
  /** Hard deadline (ms since epoch). */
  deadline: number;
  /** Stores a viewport screenshot of a popup; returns null on failure. */
  screenshot(): Promise<StoredImage | null>;
}

export interface PopupWatch {
  popups: PopupObservation[];
  /**
   * How long we actually watched: ms from navigation start to our last successful look
   * (0 = never looked). Shorter than asked when the page loaded slowly or time ran out.
   */
  watchedMs: number;
  /** When we first looked (ms from navigation start); null when we never did. */
  firstLookMs: number | null;
}

/**
 * Poll for popups during the first seconds of a shopper's first page. A popup's
 * `appearedAfterMs` is the time of the look that first saw it, so a popup already open at the
 * first look may have opened earlier (see `firstLookMs`). A page that loaded slowly still gets
 * one look, so the report says what was open by then instead of claiming a full watch.
 */
export async function watchPopups(page: Page, o: WatchPopupsOptions): Promise<PopupWatch> {
  const seen = new Map<string, PopupObservation>();
  const until = Math.min(o.startedAt + o.watchMs, o.deadline - 10_000);
  let firstLookMs: number | null = null;
  let watchedMs = 0;
  let attempts = 0;
  while (
    seen.size < 3 &&
    (Date.now() < until || (attempts === 0 && Date.now() < o.deadline - 10_000))
  ) {
    attempts += 1;
    const lookMs = Math.max(0, Date.now() - o.startedAt);
    // null = the look failed (e.g. the page was navigating): it does not count as watched.
    const found = await inPage<RawPopup[] | null>(page, detectPopupsInPage, null);
    if (found) {
      firstLookMs ??= lookMs;
      watchedMs = lookMs;
      for (const raw of found) {
        if (seen.has(raw.sig)) continue;
        const { sig, ...rest } = raw;
        const shot = seen.size < 2 ? await o.screenshot().catch(() => null) : null;
        seen.set(sig, { ...rest, appearedAfterMs: lookMs, screenshot: shot });
      }
    }
    await page.waitForTimeout(400);
  }
  return { popups: [...seen.values()], watchedMs, firstLookMs };
}

/** Fixed elements left on screen (after popups were dismissed), at scroll position 0. */
export async function detectFloating(page: Page): Promise<FloatingElement[]> {
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
  return inPage(page, detectFloatingInPage, [] as FloatingElement[]);
}

/** What covers the add-to-cart button when scrolled into view (restores scroll to top). */
export async function detectAtcCover(
  page: Page,
): Promise<OverlayReport['atcCoveredBy'] | undefined> {
  const r = await inPage<OverlayReport['atcCoveredBy'] | undefined>(
    page,
    atcCoverInPage,
    undefined,
  );
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
  return r;
}
