/**
 * Shopify theme detection from a storefront's HTML. Every Online Store 2.0 storefront prints
 * `Shopify.theme = {"name":"…","id":…,"schema_name":"…","schema_version":"…",
 * "theme_store_id":…,"role":"main"};` in an inline script. `name` is the merchant's own label
 * (often "Copy of Dawn" or "Live – 2024"); `schema_name` is the real theme it is built on.
 */

export interface ShopifyThemeInfo {
  /** The real theme (schema_name), falling back to the merchant's label. */
  theme: string;
  /** Merchant's label for the theme in Online Store → Themes. */
  label: string | null;
  version: string | null;
  /** Present when the theme was installed from the Shopify Theme Store. */
  themeStoreId: number | null;
  themeId: number | null;
  role: string | null;
  /** The merchant renamed the theme (label differs from the theme it is based on). */
  renamed: boolean;
  /** Not installed from the Shopify Theme Store: custom-built or a third-party theme. */
  custom: boolean;
}

export interface ShopifyStorefrontInfo {
  isShopify: boolean;
  shop: string | null;
  theme: ShopifyThemeInfo | null;
}

const SHOPIFY_MARKERS =
  /cdn\.shopify\.com|\/cdn\/shop\/|window\.Shopify\s*=|Shopify\.theme\s*=|Shopify\.shop\s*=|shopify-section|myshopify\.com/i;

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null;
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v)
    ? v
    : typeof v === 'string' && /^\d+$/.test(v)
      ? Number(v)
      : null;

/** Parse the `Shopify.theme = {…}` object (tolerates invalid JSON by regex fallback). */
export function parseShopifyTheme(html: string): ShopifyThemeInfo | null {
  const m = /Shopify\.theme\s*=\s*(\{[\s\S]*?\})\s*;/.exec(html);
  if (!m?.[1]) return null;
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(m[1]) as Record<string, unknown>;
  } catch {
    for (const key of ['name', 'schema_name', 'schema_version', 'role']) {
      const r = new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`).exec(m[1]);
      if (r?.[1]) raw[key] = r[1];
    }
    for (const key of ['id', 'theme_store_id']) {
      const r = new RegExp(`"${key}"\\s*:\\s*(\\d+)`).exec(m[1]);
      if (r?.[1]) raw[key] = Number(r[1]);
    }
  }
  const label = str(raw['name']);
  const schema = str(raw['schema_name']);
  const theme = schema ?? label;
  if (!theme) return null;
  const themeStoreId = num(raw['theme_store_id']);
  return {
    theme,
    label,
    version: str(raw['schema_version']),
    themeStoreId,
    themeId: num(raw['id']),
    role: str(raw['role']),
    renamed: Boolean(schema && label && label.toLowerCase() !== schema.toLowerCase()),
    custom: !themeStoreId,
  };
}

/** Is this page a Shopify storefront, and which theme does it run? */
export function detectShopifyStorefront(html: string): ShopifyStorefrontInfo {
  const shop = /Shopify\.shop\s*=\s*["']([^"']+)["']/.exec(html)?.[1] ?? null;
  const theme = parseShopifyTheme(html);
  return { isShopify: Boolean(theme || shop || SHOPIFY_MARKERS.test(html)), shop, theme };
}

/** Human label for reports: "Dawn 15.0.0" (+ the merchant's label when renamed). */
export function describeTheme(t: Pick<ShopifyThemeInfo, 'theme' | 'version'>): string {
  return t.version ? `${t.theme} ${t.version}` : t.theme;
}
