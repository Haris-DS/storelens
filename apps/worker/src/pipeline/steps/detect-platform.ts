import { detectApps } from '@storelens/checks';
import { PlatformInfoSchema, type Platform, type PlatformInfo } from '@storelens/shared';
import type { SafeFetchResult } from '../../net/http';
import { AuditError } from '../errors';

export interface HomepageFetch {
  html: SafeFetchResult;
  /** `GET /products.json?limit=1` result, when attempted. */
  productsJson?: SafeFetchResult | null;
  /** `GET /cart.js` result, when attempted. */
  cartJs?: SafeFetchResult | null;
}

const BOT_CHALLENGE_RE =
  /just a moment\.\.\.|cf-browser-verification|_cf_chl_opt|cf_chl_|challenge-platform|checking your browser|verify you are (a )?human|are you a robot|px-captcha|_pxhd|perimeterx|datadome|incapsula|_Incapsula_Resource|akamai.*reference #|access denied.*reference #|ddos-guard|hcaptcha|g-recaptcha/i;

const PASSWORD_PAGE_RE =
  /action="\/password"|template-password|password-page|id="password"|class="password|storefront-password|opening soon|enter (using|store) password/i;

interface ShopifyGlobals {
  shop?: string;
  currency?: string;
  country?: string;
  locale?: string;
  theme?: {
    id?: number;
    name?: string;
    schemaName?: string;
    schemaVersion?: string;
    role?: string;
  };
}

/** Parse `Shopify.theme = {...};`, `Shopify.shop = "..."`, etc. from inline scripts. */
export function parseShopifyGlobals(html: string): ShopifyGlobals {
  const out: ShopifyGlobals = {};
  const shop = /Shopify\.shop\s*=\s*["']([^"']+)["']/.exec(html);
  if (shop?.[1]) out.shop = shop[1];
  const currency = /Shopify\.currency\s*=\s*(\{[^}]*\})/.exec(html);
  if (currency?.[1]) {
    try {
      const parsed = JSON.parse(currency[1]) as { active?: string };
      if (typeof parsed.active === 'string') out.currency = parsed.active;
    } catch {
      const active = /"active"\s*:\s*"([A-Z]{3})"/.exec(currency[1]);
      if (active?.[1]) out.currency = active[1];
    }
  }
  const country = /Shopify\.country\s*=\s*["']([A-Z]{2})["']/.exec(html);
  if (country?.[1]) out.country = country[1];
  const locale = /Shopify\.locale\s*=\s*["']([a-zA-Z-]{2,10})["']/.exec(html);
  if (locale?.[1]) out.locale = locale[1];
  const theme = /Shopify\.theme\s*=\s*(\{.*?\})\s*;/s.exec(html);
  if (theme?.[1]) {
    try {
      const parsed = JSON.parse(theme[1]) as Record<string, unknown>;
      out.theme = {
        id: typeof parsed['id'] === 'number' ? parsed['id'] : undefined,
        name: typeof parsed['name'] === 'string' ? parsed['name'] : undefined,
        schemaName: typeof parsed['schema_name'] === 'string' ? parsed['schema_name'] : undefined,
        schemaVersion:
          typeof parsed['schema_version'] === 'string' ? parsed['schema_version'] : undefined,
        role: typeof parsed['role'] === 'string' ? parsed['role'] : undefined,
      };
    } catch {
      const name = /"name"\s*:\s*"([^"]+)"/.exec(theme[1]);
      if (name?.[1]) out.theme = { name: name[1] };
    }
  }
  return out;
}

/** External script URLs referenced in static HTML. */
export function extractScriptSrcs(html: string, baseUrl: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const src = m[1];
    if (!src) continue;
    try {
      out.add(new URL(src, baseUrl).toString());
    } catch {
      // ignore malformed
    }
  }
  return [...out];
}

/** Is the response a bot-protection challenge rather than the store? */
export function looksBotProtected(res: SafeFetchResult): boolean {
  if (res.headers['cf-mitigated'] === 'challenge') return true;
  if (
    (res.status === 403 || res.status === 503 || res.status === 429) &&
    BOT_CHALLENGE_RE.test(res.body.slice(0, 20_000))
  )
    return true;
  if (res.status === 200 && /<title>\s*just a moment/i.test(res.body.slice(0, 5_000))) return true;
  // Shopify's edge answers automated clients with a bare 429/403 and no storefront markup.
  if ((res.status === 429 || res.status === 403) && !hasShopifyHints(res)) return true;
  return false;
}

/** Is this Shopify's storefront password page? */
export function looksPasswordProtected(res: SafeFetchResult): boolean {
  const path = (() => {
    try {
      return new URL(res.finalUrl).pathname;
    } catch {
      return '';
    }
  })();
  if (/^\/password\/?$/.test(path)) return true;
  return PASSWORD_PAGE_RE.test(res.body.slice(0, 50_000)) && /shopify/i.test(res.body);
}

/** Classify a non-Shopify platform from static HTML. */
export function classifyOtherPlatform(html: string): { platform: Platform; signals: string[] } {
  const signals: string[] = [];
  const has = (re: RegExp, label: string) => {
    if (re.test(html)) {
      signals.push(label);
      return true;
    }
    return false;
  };
  if (has(/woocommerce|wc-ajax|wp-content\/plugins\/woocommerce/i, 'WooCommerce markup'))
    return { platform: 'woocommerce', signals };
  if (has(/cdn\d*\.bigcommerce\.com|bigcommerce/i, 'BigCommerce assets'))
    return { platform: 'bigcommerce', signals };
  if (has(/static1\.squarespace\.com|squarespace\.com|Squarespace/i, 'Squarespace assets'))
    return { platform: 'squarespace', signals };
  if (has(/wixstatic\.com|parastorage\.com|wix\.com/i, 'Wix assets'))
    return { platform: 'wix', signals };
  if (has(/Magento_|\/static\/version\d+\/frontend\/|mage\/cookies/i, 'Magento markup'))
    return { platform: 'magento', signals };
  if (has(/cdn\.salla\.network|salla\.sa|salla-/i, 'Salla assets'))
    return { platform: 'salla', signals };
  if (has(/<form[^>]*action=["'][^"']*\/cart/i, 'cart form present'))
    return { platform: 'other', signals };
  return { platform: 'unknown', signals };
}

/**
 * Step 2 — Detect platform (PRD §2.3). Pure over already-fetched responses so it is unit
 * testable; the orchestrator performs the fetches (homepage, then /products.json and /cart.js
 * only when Shopify signals exist).
 */
export function detectPlatform(input: HomepageFetch): PlatformInfo {
  const { html } = input;

  if (looksBotProtected(html)) {
    throw new AuditError(
      'BOT_PROTECTED',
      `Bot challenge detected (HTTP ${html.status}) at ${html.finalUrl}`,
    );
  }
  if (html.status >= 400) {
    throw new AuditError('UNREACHABLE', `Homepage returned HTTP ${html.status}`);
  }
  const contentType = html.contentType ?? '';
  if (contentType && !/text\/html|application\/xhtml/i.test(contentType)) {
    throw new AuditError('NOT_HTML', `Homepage content-type is ${contentType}`);
  }
  if (looksPasswordProtected(html)) {
    throw new AuditError('PASSWORD_PROTECTED', `Storefront password page at ${html.finalUrl}`);
  }

  const body = html.body;
  const signals: string[] = [];
  let shopifyScore = 0;
  const bump = (cond: boolean, label: string, weight = 1) => {
    if (cond) {
      signals.push(label);
      shopifyScore += weight;
    }
  };

  bump(
    Boolean(
      html.headers['x-shopid'] ||
      html.headers['x-shopify-stage'] ||
      html.headers['x-sorting-hat-shopid'],
    ),
    'Shopify response headers',
    3,
  );
  bump(
    /powered by shopify/i.test(html.headers['powered-by'] ?? '') ||
      /shopify/i.test(html.headers['server'] ?? ''),
    'Shopify server header',
    2,
  );
  bump(/cdn\.shopify\.com|\/cdn\/shop\//i.test(body), 'cdn.shopify.com assets', 2);
  bump(
    /window\.Shopify\s*=|Shopify\.theme\s*=|Shopify\.shop\s*=/.test(body),
    'window.Shopify globals',
    3,
  );
  bump(/id="shopify-section-|class="shopify-section/.test(body), 'shopify-section markup', 2);
  bump(/\.myshopify\.com/.test(body), 'myshopify.com reference', 1);
  bump(/shopify-features|ShopifyAnalytics|shopify_pay|shop-pay/i.test(body), 'Shopify scripts', 1);

  const productsJsonOk = input.productsJson
    ? input.productsJson.status === 200 && /"products"\s*:\s*\[/.test(input.productsJson.body)
    : false;
  const cartJsOk = input.cartJs
    ? input.cartJs.status === 200 &&
      /"token"\s*:/.test(input.cartJs.body) &&
      /"items"\s*:\s*\[/.test(input.cartJs.body)
    : false;
  bump(productsJsonOk, '/products.json returned products', 3);
  bump(cartJsOk, '/cart.js returned a cart', 3);

  const scriptSrcs = extractScriptSrcs(body, html.finalUrl);
  const detectedApps = detectApps(scriptSrcs);

  if (shopifyScore >= 4) {
    const globals = parseShopifyGlobals(body);
    const info: PlatformInfo = {
      platform: 'shopify',
      confidence: Math.min(1, shopifyScore / 10),
      signals,
      shopify: {
        shopDomain: globals.shop,
        themeName: globals.theme?.name,
        themeSchemaName: globals.theme?.schemaName,
        themeSchemaVersion: globals.theme?.schemaVersion,
        themeId: globals.theme?.id,
        currency: globals.currency,
        country: globals.country,
        locale: globals.locale,
      },
      detectedApps,
      passwordProtected: false,
      botProtected: false,
    };
    return PlatformInfoSchema.parse(info);
  }

  const other = classifyOtherPlatform(body);
  return PlatformInfoSchema.parse({
    platform: other.platform,
    confidence: other.platform === 'unknown' ? 0.3 : 0.7,
    signals: [...signals, ...other.signals],
    detectedApps,
    passwordProtected: false,
    botProtected: false,
  });
}

/** Whether the static HTML has enough Shopify hints to justify probing /products.json and /cart.js. */
export function hasShopifyHints(html: SafeFetchResult): boolean {
  return (
    Boolean(html.headers['x-shopid'] || html.headers['x-shopify-stage']) ||
    /cdn\.shopify\.com|\/cdn\/shop\/|window\.Shopify|Shopify\.theme|shopify-section|myshopify\.com/i.test(
      html.body,
    )
  );
}
