import 'server-only';
import {
  normalizeStoreUrl,
  parseCollectionsFeed,
  parseProductsFeed,
  type CatalogCollection,
  type CatalogProduct,
} from '@storelens/shared';
import { safeGetHtml } from './safe-fetch';

/** 20 pages × 250 = up to 5,000 products per scan. */
const MAX_PAGES = 20;
const PAGE_SIZE = 250;
/** Pause between requests so a scan never loads a store heavily. */
const REQUEST_GAP_MS = 400;
/** Stop paging before the serverless function's time limit. */
const SCAN_BUDGET_MS = 45_000;

export class StoreScanError extends Error {
  constructor(
    message: string,
    readonly code: 'INVALID_URL' | 'ROBOTS_DISALLOWED' | 'NO_PRODUCT_FEED' | 'UNREACHABLE',
  ) {
    super(message);
  }
}

export interface StoreScanResult {
  origin: string;
  domain: string;
  products: CatalogProduct[];
  collections: CatalogCollection[];
  /** More products existed than were read (limit or time budget reached). */
  truncated: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Paths disallowed for all crawlers ("User-agent: *") in robots.txt; '*' wildcards supported. */
export function robotsDisallows(robotsTxt: string, path: string): boolean {
  const rules: string[] = [];
  let applies = false;
  for (const raw of robotsTxt.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const [field, ...rest] = line.split(':');
    const value = rest.join(':').trim();
    if (!field) continue;
    const key = field.trim().toLowerCase();
    if (key === 'user-agent') applies = value === '*' || /storelens/i.test(value);
    else if (key === 'disallow' && applies && value) rules.push(value);
  }
  return rules.some((rule) => {
    const re = new RegExp(
      `^${rule
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\\\$$/, '$')}`,
    );
    return re.test(path);
  });
}

async function getJson(url: string): Promise<{ status: number; json: unknown }> {
  const r = await safeGetHtml(url, {
    accept: 'application/json',
    maxBytes: 8_000_000,
    timeoutMs: 15_000,
  });
  try {
    return { status: r.status, json: JSON.parse(r.html) };
  } catch {
    return { status: r.status, json: null };
  }
}

/**
 * Read a Shopify store's public catalogue: /products.json (paged) and /collections.json.
 * Public data only, robots.txt respected, one request at a time with a pause between them.
 */
export async function scanStore(input: string): Promise<StoreScanResult> {
  let origin: string;
  let domain: string;
  try {
    const n = normalizeStoreUrl(input);
    origin = n.url;
    domain = n.domain;
  } catch {
    throw new StoreScanError('That does not look like a store address.', 'INVALID_URL');
  }
  const started = Date.now();

  const robots = await safeGetHtml(`${origin}/robots.txt`, {
    accept: 'text/plain',
    timeoutMs: 8_000,
  })
    .then((r) => (r.status === 200 ? r.html : ''))
    .catch(() => '');
  if (robotsDisallows(robots, '/products.json'))
    throw new StoreScanError(
      'This store asks crawlers not to read its product feed (robots.txt), so we do not scan it.',
      'ROBOTS_DISALLOWED',
    );

  const products: CatalogProduct[] = [];
  let truncated = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    if (Date.now() - started > SCAN_BUDGET_MS) {
      truncated = true;
      break;
    }
    let res: { status: number; json: unknown };
    try {
      res = await getJson(`${origin}/products.json?limit=${PAGE_SIZE}&page=${page}`);
    } catch {
      if (page === 1)
        throw new StoreScanError('The store did not respond. Try again later.', 'UNREACHABLE');
      truncated = true;
      break;
    }
    if (res.status !== 200) {
      if (page === 1)
        throw new StoreScanError(
          'This store does not publish a public product feed (it may not be a Shopify store, or the feed is turned off).',
          'NO_PRODUCT_FEED',
        );
      truncated = true;
      break;
    }
    const batch = parseProductsFeed(res.json);
    if (page === 1 && batch.length === 0 && res.json === null)
      throw new StoreScanError(
        'This store does not publish a public product feed.',
        'NO_PRODUCT_FEED',
      );
    products.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    if (page === MAX_PAGES) truncated = true;
    await sleep(REQUEST_GAP_MS);
  }

  let collections: CatalogCollection[] = [];
  if (!robotsDisallows(robots, '/collections.json')) {
    await sleep(REQUEST_GAP_MS);
    collections = await getJson(`${origin}/collections.json?limit=250`)
      .then((r) => (r.status === 200 ? parseCollectionsFeed(r.json) : []))
      .catch(() => []);
  }

  // The same product can appear twice across pages if the store changes mid-scan.
  const unique = [...new Map(products.map((p) => [p.id, p])).values()];
  return { origin, domain, products: unique, collections, truncated };
}
