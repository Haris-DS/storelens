/**
 * Shopify catalogue intelligence from a store's PUBLIC product feed (/products.json): a compact
 * product list, a summary (pricing, discounts, stock, new products, vendors, types, tags) and a
 * diff between two scans (new/removed products, price moves, sales, stock changes).
 * Public data only; nothing here touches customer data.
 */
import { z } from 'zod';

export interface CatalogProduct {
  id: number;
  handle: string;
  title: string;
  vendor: string;
  type: string;
  tags: string[];
  /** Lowest variant price. */
  price: number;
  /** Highest variant price. */
  priceMax: number;
  /** Highest compare-at price above the price (the "was" price), or null when not on sale. */
  compareAt: number | null;
  /** Any variant available. */
  available: boolean;
  variants: number;
  images: number;
  createdAt: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};

const RawProduct = z.object({
  id: z.number(),
  handle: z.string(),
  title: z.string(),
  vendor: z.string().nullish(),
  product_type: z.string().nullish(),
  tags: z.union([z.array(z.string()), z.string()]).nullish(),
  created_at: z.string().nullish(),
  published_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  variants: z
    .array(
      z.object({
        price: z.union([z.string(), z.number()]).nullish(),
        compare_at_price: z.union([z.string(), z.number()]).nullish(),
        available: z.boolean().nullish(),
      }),
    )
    .nullish(),
  images: z.array(z.unknown()).nullish(),
});

export const ProductsFeedSchema = z.object({ products: z.array(z.unknown()) });

/** Normalise one page of /products.json; malformed products are skipped, not fatal. */
export function parseProductsFeed(json: unknown): CatalogProduct[] {
  const feed = ProductsFeedSchema.safeParse(json);
  if (!feed.success) return [];
  const out: CatalogProduct[] = [];
  for (const raw of feed.data.products) {
    const p = RawProduct.safeParse(raw);
    if (!p.success) continue;
    const v = p.data.variants ?? [];
    const prices = v.map((x) => num(x.price)).filter((n): n is number => n !== null);
    const price = prices.length ? Math.min(...prices) : 0;
    const compares = v
      .map((x) => num(x.compare_at_price))
      .filter((n): n is number => n !== null && n > price);
    const tags = Array.isArray(p.data.tags)
      ? p.data.tags
      : (p.data.tags ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
    out.push({
      id: p.data.id,
      handle: p.data.handle.slice(0, 255),
      title: p.data.title.slice(0, 300),
      vendor: (p.data.vendor ?? '').slice(0, 120),
      type: (p.data.product_type ?? '').slice(0, 120),
      tags: tags.slice(0, 20).map((t) => t.slice(0, 60)),
      price,
      priceMax: prices.length ? Math.max(...prices) : price,
      compareAt: compares.length ? Math.max(...compares) : null,
      available: v.some((x) => x.available !== false),
      variants: v.length,
      images: p.data.images?.length ?? 0,
      createdAt: p.data.created_at ?? null,
      publishedAt: p.data.published_at ?? null,
      updatedAt: p.data.updated_at ?? null,
    });
  }
  return out;
}

export interface CatalogCollection {
  handle: string;
  title: string;
  productsCount: number | null;
}

export function parseCollectionsFeed(json: unknown): CatalogCollection[] {
  const r = z
    .object({
      collections: z.array(
        z.object({
          handle: z.string(),
          title: z.string(),
          products_count: z.number().nullish(),
        }),
      ),
    })
    .safeParse(json);
  if (!r.success) return [];
  return r.data.collections.map((c) => ({
    handle: c.handle.slice(0, 255),
    title: c.title.slice(0, 200),
    productsCount: c.products_count ?? null,
  }));
}

export interface CatalogSummary {
  productCount: number;
  availableCount: number;
  soldOutCount: number;
  variantCount: number;
  price: { min: number; median: number; average: number; max: number } | null;
  /** Products by price band (e.g. "0–25"), for a distribution chart. */
  priceBands: Array<{ label: string; count: number }>;
  discountedCount: number;
  /** Average discount on discounted products (0–1). */
  averageDiscount: number | null;
  /** Biggest discounts, highest first. */
  topDiscounts: Array<{
    handle: string;
    title: string;
    price: number;
    compareAt: number;
    off: number;
  }>;
  newLast30Days: number;
  newest: Array<{ handle: string; title: string; publishedAt: string }>;
  vendors: Array<{ name: string; count: number }>;
  types: Array<{ name: string; count: number }>;
  tags: Array<{ name: string; count: number }>;
  collectionCount: number;
  topCollections: Array<{ title: string; handle: string; productsCount: number | null }>;
  /** Products with only one image (weak product pages). */
  singleImageCount: number;
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

function topCounts(values: string[], n: number): Array<{ name: string; count: number }> {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, n);
}

function bands(prices: number[]): Array<{ label: string; count: number }> {
  const edges = [0, 25, 50, 100, 200, 500, 1000];
  return edges.map((lo, i) => {
    const hi = edges[i + 1];
    return {
      label: hi === undefined ? `${lo}+` : `${lo}–${hi}`,
      count: prices.filter((p) => p >= lo && (hi === undefined || p < hi)).length,
    };
  });
}

export function analyzeCatalog(
  products: CatalogProduct[],
  collections: CatalogCollection[] = [],
  now = new Date(),
): CatalogSummary {
  const prices = products
    .map((p) => p.price)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  const discounted = products.filter((p) => p.compareAt !== null && p.compareAt > p.price);
  const offs = discounted.map((p) => 1 - p.price / (p.compareAt as number));
  const cutoff = now.getTime() - 30 * 86_400_000;
  const published = products
    .filter((p) => p.publishedAt && !Number.isNaN(Date.parse(p.publishedAt)))
    .sort((a, b) => Date.parse(b.publishedAt as string) - Date.parse(a.publishedAt as string));
  return {
    productCount: products.length,
    availableCount: products.filter((p) => p.available).length,
    soldOutCount: products.filter((p) => !p.available).length,
    variantCount: products.reduce((n, p) => n + p.variants, 0),
    price: prices.length
      ? {
          min: prices[0] as number,
          median: prices[Math.floor(prices.length / 2)] as number,
          average: round(prices.reduce((a, b) => a + b, 0) / prices.length),
          max: prices[prices.length - 1] as number,
        }
      : null,
    priceBands: bands(prices),
    discountedCount: discounted.length,
    averageDiscount: offs.length ? round(offs.reduce((a, b) => a + b, 0) / offs.length, 3) : null,
    topDiscounts: discounted
      .map((p) => ({
        handle: p.handle,
        title: p.title,
        price: p.price,
        compareAt: p.compareAt as number,
        off: round(1 - p.price / (p.compareAt as number), 3),
      }))
      .sort((a, b) => b.off - a.off)
      .slice(0, 10),
    newLast30Days: published.filter((p) => Date.parse(p.publishedAt as string) >= cutoff).length,
    newest: published.slice(0, 10).map((p) => ({
      handle: p.handle,
      title: p.title,
      publishedAt: p.publishedAt as string,
    })),
    vendors: topCounts(
      products.map((p) => p.vendor),
      10,
    ),
    types: topCounts(
      products.map((p) => p.type),
      10,
    ),
    tags: topCounts(
      products.flatMap((p) => p.tags),
      15,
    ),
    collectionCount: collections.length,
    topCollections: [...collections]
      .sort((a, b) => (b.productsCount ?? 0) - (a.productsCount ?? 0))
      .slice(0, 10)
      .map((c) => ({ title: c.title, handle: c.handle, productsCount: c.productsCount })),
    singleImageCount: products.filter((p) => p.images <= 1).length,
  };
}

export interface CatalogChange {
  handle: string;
  title: string;
  before?: number | null;
  after?: number | null;
}

export interface CatalogDiff {
  added: CatalogChange[];
  removed: CatalogChange[];
  priceUp: CatalogChange[];
  priceDown: CatalogChange[];
  saleStarted: CatalogChange[];
  saleEnded: CatalogChange[];
  soldOut: CatalogChange[];
  backInStock: CatalogChange[];
}

/** What changed between two scans of the same store (lists capped at 50 each). */
export function diffCatalogs(previous: CatalogProduct[], current: CatalogProduct[]): CatalogDiff {
  const before = new Map(previous.map((p) => [p.id, p]));
  const after = new Map(current.map((p) => [p.id, p]));
  const cap = (xs: CatalogChange[]) => xs.slice(0, 50);
  const d: CatalogDiff = {
    added: [],
    removed: [],
    priceUp: [],
    priceDown: [],
    saleStarted: [],
    saleEnded: [],
    soldOut: [],
    backInStock: [],
  };
  for (const p of current) {
    const old = before.get(p.id);
    if (!old) {
      d.added.push({ handle: p.handle, title: p.title, after: p.price });
      continue;
    }
    if (p.price > old.price)
      d.priceUp.push({ handle: p.handle, title: p.title, before: old.price, after: p.price });
    if (p.price < old.price)
      d.priceDown.push({ handle: p.handle, title: p.title, before: old.price, after: p.price });
    if (p.compareAt !== null && old.compareAt === null)
      d.saleStarted.push({ handle: p.handle, title: p.title, before: p.compareAt, after: p.price });
    if (p.compareAt === null && old.compareAt !== null)
      d.saleEnded.push({ handle: p.handle, title: p.title, before: old.price, after: p.price });
    if (!p.available && old.available) d.soldOut.push({ handle: p.handle, title: p.title });
    if (p.available && !old.available) d.backInStock.push({ handle: p.handle, title: p.title });
  }
  for (const p of previous)
    if (!after.has(p.id)) d.removed.push({ handle: p.handle, title: p.title, before: p.price });
  return {
    added: cap(d.added),
    removed: cap(d.removed),
    priceUp: cap(d.priceUp),
    priceDown: cap(d.priceDown),
    saleStarted: cap(d.saleStarted),
    saleEnded: cap(d.saleEnded),
    soldOut: cap(d.soldOut),
    backInStock: cap(d.backInStock),
  };
}

/** CSV of the product list (spreadsheet-safe: formula-looking cells are prefixed with '). */
export function catalogToCsv(products: CatalogProduct[], origin: string): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'title',
    'url',
    'vendor',
    'type',
    'price',
    'price_max',
    'compare_at',
    'discount_pct',
    'available',
    'variants',
    'images',
    'published_at',
    'tags',
  ];
  const rows = products.map((p) =>
    [
      p.title,
      `${origin}/products/${p.handle}`,
      p.vendor,
      p.type,
      p.price,
      p.priceMax,
      p.compareAt ?? '',
      p.compareAt ? Math.round((1 - p.price / p.compareAt) * 100) : '',
      p.available ? 'yes' : 'no',
      p.variants,
      p.images,
      p.publishedAt ?? '',
      p.tags.join('; '),
    ]
      .map(cell)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}
