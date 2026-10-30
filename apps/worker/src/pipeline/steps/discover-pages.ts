import { z } from 'zod';
import type { PlatformInfo } from '@storelens/shared';
import type { SafeHttpClient } from '../../net/http.js';
import type { RobotsPolicy } from '../../services/robots.js';
import { AuditError } from '../errors.js';

export interface DiscoveredPages {
  home: string;
  collection: string | null;
  product: string | null;
  /** Shopify product handle for `/products/<handle>.js`. */
  productHandle: string | null;
  cart: string | null;
  notes: string[];
}

export interface DiscoverInput {
  origin: string;
  homepageHtml: string;
  platform: PlatformInfo;
  robots: RobotsPolicy;
  http: SafeHttpClient;
  /** Called before each extra HTTP request (1 req/s throttle). */
  throttle(): Promise<void>;
}

const ProductsJsonSchema = z.object({
  products: z.array(
    z.object({
      handle: z.string(),
      title: z.string().optional(),
      images: z.array(z.unknown()).optional(),
      variants: z.array(z.object({ available: z.boolean().optional() })).optional(),
      published_at: z.string().nullable().optional(),
    }),
  ),
});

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

const COLLECTION_PATH_RE = /^\/collections\/(?!all\/?$)[^/?#]+\/?$/;
const PRODUCT_PATH_RE = /^\/(?:collections\/[^/?#]+\/)?products\/([^/?#]+)\/?$/;
const GENERIC_COLLECTION_RE = /\/(collections?|category|categories|shop|catalog|c)\/[^/?#]+\/?$/i;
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

  if (platform.platform !== 'shopify') {
    const collection =
      links.find((l) => GENERIC_COLLECTION_RE.test(pathOf(l)) && robots.canFetch(l)) ?? null;
    const product =
      links.find((l) => GENERIC_PRODUCT_RE.test(pathOf(l)) && robots.canFetch(l)) ?? null;
    const cart = links.find((l) => /\/(cart|basket|bag)\/?$/i.test(pathOf(l))) ?? null;
    if (!product) notes.push('No product page link found on the homepage (limited audit).');
    return { home: origin + '/', collection, product, productHandle: null, cart, notes };
  }

  // --- Collection --------------------------------------------------------------------
  let collection: string | null =
    links.find((l) => COLLECTION_PATH_RE.test(pathOf(l)) && robots.canFetch(l)) ?? null;
  if (!collection) {
    const url = `${origin}/collections.json?limit=10`;
    if (robots.canFetch(url)) {
      await input.throttle();
      const res = await http.fetch(url, { timeoutMs: 10_000 }).catch(() => null);
      const parsed =
        res && res.status === 200 ? CollectionsJsonSchema.safeParse(safeJson(res.body)) : null;
      const best = parsed?.success
        ? parsed.data.collections.filter(
            (c) => c.handle !== 'frontpage' && (c.products_count ?? 1) > 0,
          )[0]
        : undefined;
      if (best) collection = `${origin}/collections/${best.handle}`;
    }
  }
  if (!collection) {
    const all = `${origin}/collections/all`;
    if (robots.canFetch(all)) collection = all;
    else notes.push('No collection page could be discovered.');
  }

  // --- Product (bestseller-looking) ---------------------------------------------------
  let product: string | null = null;
  let productHandle: string | null = null;

  const bestSelling = `${origin}/collections/all?sort_by=best-selling`;
  if (robots.canFetch(bestSelling)) {
    await input.throttle();
    const res = await http.fetch(bestSelling, { timeoutMs: 15_000 }).catch(() => null);
    if (res && res.status === 200) {
      const first = extractLinks(res.body, origin).find((l) => PRODUCT_PATH_RE.test(pathOf(l)));
      if (first) {
        product = first;
        productHandle = PRODUCT_PATH_RE.exec(pathOf(first))?.[1] ?? null;
        notes.push('Product chosen from best-selling sort.');
      }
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
            (p.variants ?? []).some((v) => v.available !== false) && (p.images ?? []).length > 0,
        );
        const pick = candidates[0] ?? parsed.data.products[0];
        if (pick) {
          product = `${origin}/products/${pick.handle}`;
          productHandle = pick.handle;
          notes.push('Product chosen from /products.json (first available product with images).');
        }
      }
    }
  }

  if (!product) {
    const first = links.find((l) => PRODUCT_PATH_RE.test(pathOf(l)) && robots.canFetch(l));
    if (first) {
      product = first;
      productHandle = PRODUCT_PATH_RE.exec(pathOf(first))?.[1] ?? null;
      notes.push('Product chosen from the first product link on the homepage.');
    }
  }

  if (!product && collection && robots.canFetch(collection)) {
    await input.throttle();
    const res = await http.fetch(collection, { timeoutMs: 15_000 }).catch(() => null);
    if (res && res.status === 200) {
      const first = extractLinks(res.body, origin).find((l) => PRODUCT_PATH_RE.test(pathOf(l)));
      if (first) {
        product = first;
        productHandle = PRODUCT_PATH_RE.exec(pathOf(first))?.[1] ?? null;
        notes.push('Product chosen from the collection page.');
      }
    }
  }

  if (!product)
    throw new AuditError(
      'NO_PRODUCT_FOUND',
      'No product page could be discovered from the homepage, /products.json or a collection.',
    );

  // Canonicalize nested collection product URLs to /products/<handle>.
  if (productHandle) product = `${origin}/products/${productHandle}`;

  return { home: `${origin}/`, collection, product, productHandle, cart: `${origin}/cart`, notes };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
