import { z } from 'zod';
import type { PlatformInfo } from '@storelens/shared';
import type { HttpFetcher } from '../../net/http';
import type { RobotsPolicy } from '../../services/robots';
import { AuditError } from '../errors';

export interface DiscoveredPages {
  home: string;
  collection: string | null;
  product: string | null;
  /** Shopify product handle for `/products/<handle>.js`. */
  productHandle: string | null;
  cart: string | null;
  /** A non-product/collection page the merchant pasted; captured first and audited on its own. */
  landing?: string | null;
  notes: string[];
}

export interface DiscoverInput {
  origin: string;
  homepageHtml: string;
  platform: PlatformInfo;
  robots: RobotsPolicy;
  http: HttpFetcher;
  /** Called before each extra HTTP request (1 req/s throttle). */
  throttle(): Promise<void>;
  /** The page the merchant pasted, if not the homepage; product/collection links are honoured. */
  entryUrl?: string | null;
}

const ProductsJsonSchema = z.object({
  products: z.array(
    z.object({
      handle: z.string(),
      title: z.string().optional(),
      images: z.array(z.unknown()).optional(),
      variants: z
        .array(z.object({ available: z.boolean().optional(), price: z.unknown().optional() }))
        .optional(),
      published_at: z.string().nullable().optional(),
    }),
  ),
});

/** The part of `/products/<handle>.js` that says whether a product costs anything (in cents). */
const ProductPriceSchema = z.object({ price: z.number(), price_max: z.number().optional() });

const CollectionsJsonSchema = z.object({
  collections: z.array(
    z.object({
      handle: z.string(),
      products_count: z.number().optional(),
      title: z.string().optional(),
    }),
  ),
});

function absolute(href: string, origin: string): string | null {
  try {
    const u = new URL(href, origin);
    if (u.origin !== new URL(origin).origin) return null;
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

/** Extract same-origin links from HTML in document order. */
export function extractLinks(html: string, origin: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["']/gi)) {
    const abs = m[1] ? absolute(m[1], origin) : null;
    if (abs && !seen.has(abs)) {
      seen.add(abs);
      out.push(abs);
    }
  }
  return out;
}

// `frontpage` is Shopify's hidden homepage collection, not a real category page.
const COLLECTION_PATH_RE = /^\/collections\/(?!(?:all|frontpage)\/?$)[^/?#]+\/?$/;
const PRODUCT_PATH_RE = /^\/(?:collections\/[^/?#]+\/)?products\/([^/?#]+)\/?$/;
const GENERIC_COLLECTION_RE = /\/(collections?|category|categories|shop|catalog|c)\/[^/?#]+\/?$/i;
/**
 * Handles that are not representative merchandise: auditing a gift card or a shipping-protection
 * add-on produces meaningless product-page findings (no reviews, variants or delivery info).
 */
function urlPath(u: string): string {
  try {
    return new URL(u).pathname;
  } catch {
    return u;
  }
}

const NON_MERCH_HANDLE_RE =
  /gift-?card|e-?gift|giftcard|donat|shipping-?protection|package-?protection|route-?protection|insurance|warranty|members?(hip|-only)|sample|free-?gift|tip\b|custom-?order|deposit/i;

export function isMerchProductUrl(url: string): boolean {
  const handle = PRODUCT_PATH_RE.exec(urlPath(url))?.[1];
  return handle !== undefined && !NON_MERCH_HANDLE_RE.test(handle);
}

/**
 * Pick the most representative product link from a page: merchandise only, preferring links
 * that appear more than once (product grids link both the image and the title; header menus
 * usually link a product once), otherwise the first merchandise link.
 */
export function pickProductLink(
  links: readonly string[],
  allowed: (url: string) => boolean = () => true,
): string | undefined {
  const merch = links.filter((l) => isMerchProductUrl(l) && allowed(l));
  const counts = new Map<string, number>();
  for (const l of merch) {
    const key = PRODUCT_PATH_RE.exec(urlPath(l))?.[1] ?? l;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (
    merch.find((l) => (counts.get(PRODUCT_PATH_RE.exec(urlPath(l))?.[1] ?? l) ?? 0) > 1) ?? merch[0]
  );
}

/** How many linked products may be looked up while searching for one that costs something. */
const MAX_PRICE_CHECKS = 3;

/** A collection with fewer products than this shows little of how shoppers browse the store. */
const MIN_COLLECTION_PRODUCTS = 4;

/**
 * Whether every variant is listed at zero, as free gifts and downloads are. A price that is missing
 * or unreadable does not make a product free.
 */
function isListedFree(variants: readonly { price?: unknown }[] | undefined): boolean {
  if (!variants || variants.length === 0) return false;
  return variants.every(({ price }) => {
    if (typeof price === 'number') return price === 0;
    return typeof price === 'string' && /^\s*0+(?:[.,]0+)?\s*$/.test(price);
  });
}

const GENERIC_PRODUCT_RE = /\/(products?|item|p|dp)\/[^/?#]+\/?$/i;

/**
 * Step 3 — Discover pages (PRD §2.3): homepage → one collection → one bestseller-looking
 * product → cart. Respects robots.txt (ADR-010) and the request throttle.
 */
export async function discoverPages(input: DiscoverInput): Promise<DiscoveredPages> {
  const { origin, homepageHtml, platform, robots, http } = input;
  const notes: string[] = [];
  const links = extractLinks(homepageHtml, origin);
  const pathOf = (u: string) => new URL(u).pathname;

  // The merchant's own link wins over auto-discovery. The path is re-applied to the final origin
  // (the homepage may have redirected, e.g. shop.com → www.shop.com).
  let entryProduct: string | null = null;
  let entryCollection: string | null = null;
  let landing: string | null = null;
  if (input.entryUrl) {
    const entryPath = urlPath(input.entryUrl).replace(/\/+$/, '');
    const entry = `${origin}${entryPath}`;
    const shopify = platform.platform === 'shopify';
    const handle = shopify ? PRODUCT_PATH_RE.exec(entryPath)?.[1] : undefined;
    if (!robots.canFetch(entry)) {
      notes.push('The page you entered is blocked by robots.txt, so we audited other pages.');
    } else if (handle) {
      entryProduct = `${origin}/products/${handle}`;
    } else if (
      shopify
        ? COLLECTION_PATH_RE.test(entryPath) || entryPath === '/collections/all'
        : GENERIC_COLLECTION_RE.test(entryPath)
    ) {
      entryCollection = entry;
    } else if (!shopify && GENERIC_PRODUCT_RE.test(entryPath)) {
      entryProduct = entry;
    } else if (entryPath && entryPath !== '/') {
      landing = entry;
      notes.push(
        'Audited the page you entered first, then the store’s main pages (homepage, a collection, a product and the cart).',
      );
    }
  }

  if (platform.platform !== 'shopify') {
    const collection =
      entryCollection ??
      links.find((l) => GENERIC_COLLECTION_RE.test(pathOf(l)) && robots.canFetch(l)) ??
      null;
    const isGenericProduct = (l: string) =>
      GENERIC_PRODUCT_RE.test(pathOf(l)) &&
      !NON_MERCH_HANDLE_RE.test(pathOf(l)) &&
      robots.canFetch(l);
    let product: string | null = entryProduct ?? links.find(isGenericProduct) ?? null;
    // JavaScript-rendered storefronts often link only a few nav items in their HTML; their
    // collection pages usually server-render the product grid.
    if (!product && collection) {
      await input.throttle();
      const res = await http.fetch(collection, { timeoutMs: 15_000 }).catch(() => null);
      if (res && res.status === 200) {
        product = extractLinks(res.body, origin).find(isGenericProduct) ?? null;
        if (product) notes.push('Product chosen from the collection page.');
      }
    }
    const cart = links.find((l) => /\/(cart|basket|bag)\/?$/i.test(pathOf(l))) ?? null;
    if (!product) notes.push('No product page link found on the homepage (limited audit).');
    return { home: origin + '/', collection, product, productHandle: null, cart, landing, notes };
  }

  // --- Collection --------------------------------------------------------------------
  let collection: string | null =
    entryCollection ??
    links.find((l) => COLLECTION_PATH_RE.test(pathOf(l)) && robots.canFetch(l)) ??
    null;
  if (!collection) {
    const url = `${origin}/collections.json?limit=10`;
    if (robots.canFetch(url)) {
      await input.throttle();
      const res = await http.fetch(url, { timeoutMs: 10_000 }).catch(() => null);
      const parsed =
        res && res.status === 200 ? CollectionsJsonSchema.safeParse(safeJson(res.body)) : null;
      const listed = parsed?.success
        ? parsed.data.collections.filter(
            (c) => c.handle !== 'frontpage' && (c.products_count ?? 1) > 0,
          )
        : [];
      // A one-product collection says nothing about browsing, so take the first one with a real
      // choice of products, or else the largest.
      const size = (c: (typeof listed)[number]) => c.products_count ?? MIN_COLLECTION_PRODUCTS;
      const best =
        listed.find((c) => size(c) >= MIN_COLLECTION_PRODUCTS) ??
        [...listed].sort((a, b) => size(b) - size(a))[0];
      if (best) collection = `${origin}/collections/${best.handle}`;
    }
  }
  if (!collection) {
    const all = `${origin}/collections/all`;
    if (robots.canFetch(all)) collection = all;
    else notes.push('No collection page could be discovered.');
  }

  // --- Product (bestseller-looking) ---------------------------------------------------
  let product: string | null = entryProduct;
  let productHandle: string | null = entryProduct
    ? (PRODUCT_PATH_RE.exec(pathOf(entryProduct))?.[1] ?? null)
    : null;
  if (entryProduct) notes.push('Audited the product page you entered.');
  if (entryCollection) notes.push('Audited the collection page you entered.');

  // Free gifts and downloads sit in many orders, so they rank high in best-seller lists, but their
  // page says nothing about how the store sells. A few links are looked up to skip them; a free
  // product is used only when nothing else is found.
  let freeProduct: { url: string; note: string } | null = null;
  const freeHandles = new Set<string>();
  let priceChecks = 0;
  const handleIn = (url: string) => PRODUCT_PATH_RE.exec(pathOf(url))?.[1] ?? null;
  const isFree = async (handle: string): Promise<boolean> => {
    const url = `${origin}/products/${handle}.js`;
    if (priceChecks >= MAX_PRICE_CHECKS || !robots.canFetch(url)) return false;
    priceChecks += 1;
    await input.throttle();
    const res = await http.fetch(url, { timeoutMs: 10_000 }).catch(() => null);
    const parsed =
      res && res.status === 200 ? ProductPriceSchema.safeParse(safeJson(res.body)) : null;
    return parsed?.success === true && (parsed.data.price_max ?? parsed.data.price) === 0;
  };
  const pickFromLinks = async (
    from: readonly string[],
    note: string,
    allowed: (url: string) => boolean = () => true,
  ): Promise<boolean> => {
    for (;;) {
      const link = pickProductLink(from, (l) => allowed(l) && !freeHandles.has(handleIn(l) ?? ''));
      if (!link) return false;
      const handle = handleIn(link);
      if (handle && (await isFree(handle))) {
        freeHandles.add(handle);
        freeProduct ??= { url: link, note };
        // Out of lookups: the remaining links cannot be told from gifts, so try the next source.
        if (priceChecks >= MAX_PRICE_CHECKS) return false;
        continue;
      }
      product = link;
      productHandle = handle;
      notes.push(note);
      return true;
    }
  };

  const bestSelling = `${origin}/collections/all?sort_by=best-selling`;
  if (!product && robots.canFetch(bestSelling)) {
    await input.throttle();
    const res = await http.fetch(bestSelling, { timeoutMs: 15_000 }).catch(() => null);
    if (res && res.status === 200) {
      await pickFromLinks(extractLinks(res.body, origin), 'Product chosen from best-selling sort.');
    }
  }

  if (!product) {
    const url = `${origin}/products.json?limit=12`;
    if (robots.canFetch(url)) {
      await input.throttle();
      const res = await http.fetch(url, { timeoutMs: 10_000 }).catch(() => null);
      const parsed =
        res && res.status === 200 ? ProductsJsonSchema.safeParse(safeJson(res.body)) : null;
      if (parsed?.success) {
        const candidates = parsed.data.products.filter(
          (p) =>
            !NON_MERCH_HANDLE_RE.test(p.handle) &&
            (p.variants ?? []).some((v) => v.available !== false) &&
            (p.images ?? []).length > 0,
        );
        const note = 'Product chosen from /products.json (first available product with images).';
        const gift = candidates[0];
        const pick =
          candidates.find((p) => !isListedFree(p.variants)) ??
          (gift ? undefined : parsed.data.products[0]);
        if (pick) {
          product = `${origin}/products/${pick.handle}`;
          productHandle = pick.handle;
          notes.push(note);
        } else if (gift) {
          freeHandles.add(gift.handle);
          freeProduct ??= { url: `${origin}/products/${gift.handle}`, note };
        }
      }
    }
  }

  if (!product) {
    await pickFromLinks(links, 'Product chosen from the first product link on the homepage.', (l) =>
      robots.canFetch(l),
    );
  }

  if (!product && collection && robots.canFetch(collection)) {
    await input.throttle();
    const res = await http.fetch(collection, { timeoutMs: 15_000 }).catch(() => null);
    if (res && res.status === 200) {
      await pickFromLinks(
        extractLinks(res.body, origin),
        'Product chosen from the collection page.',
      );
    }
  }

  if (!product && freeProduct) {
    product = freeProduct.url;
    productHandle = handleIn(freeProduct.url);
    notes.push(freeProduct.note);
  }

  if (!product)
    throw new AuditError(
      'NO_PRODUCT_FOUND',
      'No product page could be discovered from the homepage, /products.json or a collection.',
    );

  // Canonicalize nested collection product URLs to /products/<handle>.
  if (productHandle) product = `${origin}/products/${productHandle}`;

  return {
    home: `${origin}/`,
    collection,
    product,
    productHandle,
    cart: `${origin}/cart`,
    landing,
    notes,
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
