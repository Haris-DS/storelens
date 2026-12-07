import type { PageCapture, PageType } from '@storelens/shared';
import { EMPTY_CART_RE } from './text';

/**
 * Whether a capture shows the page we meant to audit. A capture of an error page, a bot check
 * or a password page says nothing about the store, so checks must not judge it: a missing
 * "Add to cart" on a Cloudflare challenge is not a finding. These helpers only read the
 * captured snapshot (status, URL, title, visible text), never the network.
 */

/** How a page is named in merchant-facing reasons. */
const PAGE_NAME: Record<PageType, string> = {
  home: 'homepage',
  collection: 'collection page',
  product: 'product page',
  cart: 'cart page',
  cart_drawer: 'cart drawer',
  landing: 'page you asked us to check',
};

export type UnusablePageKind = 'password_page' | 'bot_check' | 'access_denied' | 'error_page';

export interface UnusablePage {
  kind: UnusablePageKind;
  /** Merchant-facing reason, used as the summary of every check that could not run. */
  reason: string;
}

/** Bot-protection interstitials (Cloudflare, Imperva/Incapsula, PerimeterX, DataDome …). */
const CHALLENGE_TITLE_RE =
  /^\s*(just a moment\s*(\.\.\.|…)?|attention required!? \| cloudflare|please wait\s*(\.\.\.|…)? \| cloudflare|one more step|checking your browser\b.*|ddos-guard|pardon our interruption|verify(ing)? (that )?you are (a )?human\b.*|are you a (robot|human)\??|robot or human\??|human verification|security check(point)?|bot check)\s*$/i;
const CHALLENGE_TEXT_RE =
  /checking (if the site connection is secure|your browser before accessing)|needs to review the security of your connection|enable javascript and cookies to continue|verify(ing)? (that )?you are (a )?human|press (&|and) hold to confirm|please complete the security check|incapsula incident id|request unsuccessful\. incapsula|access to this page has been denied|pardon our interruption|ddos protection by|performance (&|and) security by cloudflare/i;

/** "Access denied" pages from CDNs / WAFs (Akamai, Cloudflare 1020, nginx …). */
const DENIED_TITLE_RE =
  /^\s*(access denied|403 forbidden|403|forbidden|error 1020|access to this page has been denied)\s*([-–—|:•·]|$)/i;
const DENIED_TEXT_RE =
  /\b(access denied|you don'?t have permission to access|you do not have access to|error 1020|the owner of this website .{0,60}has banned)\b/i;

/** "Page not found" served with HTTP 200 (soft 404). Titles only: "404", "Page not found – Store". */
const NOT_FOUND_TITLE_RE =
  /^\s*(404(\s*(error|not found|page not found))?|(error )?page not found|not found)\s*([-–—|:•·]|$)|([-–—|:•·]|^)\s*(404|page not found)\s*$/i;

/** Challenge / denied pages are tiny; real store pages have far more visible text than this. */
const SHORT_PAGE_CHARS = 1_500;

/**
 * Why a capture does not show the store's real page, or null when it does. Order matters:
 * password and challenge pages often come with 401/403/503, and naming them is more useful
 * than a bare status code.
 */
export function classifyUnusablePage(capture: PageCapture): UnusablePage | null {
  const page = PAGE_NAME[capture.pageType];
  const title = capture.dom.title.trim();
  const text = capture.dom.bodyText;
  const short = text.length <= SHORT_PAGE_CHARS;
  const status = capture.httpStatus;

  if (isPasswordPage(capture)) {
    return {
      kind: 'password_page',
      reason: `The store is password-protected: the ${page} showed the “Enter store password” page instead of the store, so this could not be checked.`,
    };
  }
  if (CHALLENGE_TITLE_RE.test(title) || (short && CHALLENGE_TEXT_RE.test(text))) {
    return {
      kind: 'bot_check',
      reason: `The ${page} showed a bot check${title ? ` (“${title.slice(0, 60)}”)` : ''} instead of the store, so this could not be checked.`,
    };
  }
  if (
    DENIED_TITLE_RE.test(title) ||
    (short && (status === 401 || status === 403 || status === null) && DENIED_TEXT_RE.test(text))
  ) {
    return {
      kind: 'access_denied',
      reason: `The ${page} refused access to our browser (“Access denied”), so this could not be checked.`,
    };
  }
  if (status !== null && status >= 400) {
    return {
      kind: 'error_page',
      reason: `The ${page} returned an error (HTTP ${status}) when we loaded it, so this could not be checked.`,
    };
  }
  if (NOT_FOUND_TITLE_RE.test(title)) {
    return {
      kind: 'error_page',
      reason: `The ${page} showed a “page not found” message (“${title.slice(0, 60)}”), so this could not be checked.`,
    };
  }
  return null;
}

/** Merchant-facing reason a capture cannot be judged, or null when it shows the real page. */
export function unusablePageReason(capture: PageCapture): string | null {
  return classifyUnusablePage(capture)?.reason ?? null;
}

/** Shopify's storefront password page (every URL redirects to /password while it is on). */
function isPasswordPage(capture: PageCapture): boolean {
  let path = '';
  try {
    path = new URL(capture.finalUrl).pathname.replace(/\/+$/, '');
  } catch {
    // keep '' (finalUrl is validated as a URL; this is belt and braces)
  }
  if (path === '/password') return true;
  // Same page served without a redirect: the theme's password form posts to /password.
  return (
    /<form\b[^>]*\baction=["'](https?:\/\/[^"']+)?\/password["']/i.test(capture.dom.html) &&
    /<input\b[^>]*\btype=["']password["']/i.test(capture.dom.html)
  );
}

/**
 * Why a cart capture cannot be judged for what a filled cart shows, or null when it showed
 * products (or is not a cart). A cart only shows upsells, express checkout, totals and
 * free-shipping progress once something is in it, so judging an empty cart reports problems
 * that are not there.
 *
 * Evidence, strongest first: the cart contents read from the store (`cart.itemCount`), then
 * whether the crawler added a product at all, then a visible "your cart is empty" message.
 */
export function emptyCartReason(capture: PageCapture): string | null {
  if (capture.pageType !== 'cart' && capture.pageType !== 'cart_drawer') return null;
  // The "no drawer opened" record (only cart.type reads it) shows no cart at all.
  if (capture.pageType === 'cart_drawer' && capture.drawerOpened === false)
    return 'No cart drawer opened when we added a product, so there was no drawer to check.';
  const where = capture.pageType === 'cart_drawer' ? 'cart drawer' : 'cart';
  if (capture.cart) {
    return capture.cart.itemCount === 0
      ? `The ${where} was empty when we captured it (adding a product did not work), so this could not be checked.`
      : null;
  }
  if (capture.addedToCart === false) {
    return `The ${where} was empty when we captured it: we only add a product to the cart automatically on Shopify stores, so this could not be checked.`;
  }
  if (showsEmptyCartMessage(capture)) {
    return `The ${where} showed “your cart is empty” when we captured it, so this could not be checked.`;
  }
  return null;
}

/** A visible, short "your cart is empty" message (inside the drawer scope for drawers). */
function showsEmptyCartMessage(capture: PageCapture): boolean {
  const inScope = capture.scope ? new Set(capture.scope.idx) : null;
  return capture.dom.elements.some(
    (e) =>
      e.visible &&
      e.text.length > 0 &&
      e.text.length <= 120 &&
      (!inScope || inScope.has(e.idx)) &&
      EMPTY_CART_RE.test(e.text),
  );
}
