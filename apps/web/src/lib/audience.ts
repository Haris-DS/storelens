import 'server-only';
import { conversionNote, unitsPerUsd } from '@storelens/shared';
import {
  buildMultiMarketInsights,
  buildPixelAudit,
  buildAudienceProfile,
  buildMarketInsights,
  buildSiteSignals,
  type AudienceProfile,
  type AudienceSignals,
  type CapturedPage,
  type MarketInsights,
  type MultiMarketInsights,
  type PixelAudit,
  type SiteSignals,
} from '@storelens/analytics';
import { db } from './db';
import { usdRatesFor } from './fx';
import { env } from './env';

/**
 * Audience hypotheses for a finished audit, built from the page captures the worker already
 * stored (home, collection, product — the same evidence the checks used). Nothing is fetched
 * from the store itself at report time.
 */

const PAGE_PRIORITY = ['product', 'home', 'collection'] as const;
const MAX_TEXT_CHARS = 6000;

/** Minimal shape read from a stored PageCapture JSON (validated loosely: older captures vary). */
interface CaptureLike {
  pageType?: string;
  url?: string;
  dom?: {
    title?: string;
    lang?: string;
    bodyText?: string;
    html?: string;
    headings?: Array<{ level?: number; text?: string }>;
    jsonLd?: unknown[];
    scriptHosts?: string[];
    scriptSrcs?: string[];
    elements?: Array<{ tag?: string; visible?: boolean; alt?: string }>;
    shopify?: { currency?: string; country?: string; locale?: string };
  };
  pixelHits?: Array<{ key: string; count: number; ids: string[] }>;
  product?: {
    title?: string;
    price?: number;
    compareAtPrice?: number | null;
    productType?: string;
    vendor?: string;
    descriptionText?: string;
    tags?: string[];
  };
  cart?: { currency?: string };
}

async function fetchCapture(key: string): Promise<CaptureLike | null> {
  const base = env().STORAGE_PUBLIC_URL?.replace(/\/+$/, '');
  // Keys are written by our worker (`audits/<id>/…`); refuse anything else.
  if (!base || !/^audits\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(key)) return null;
  try {
    const res = await fetch(`${base}/${key}`, {
      // Captures are immutable (unique key per upload), so the cache never needs revalidation.
      cache: 'force-cache',
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as CaptureLike;
  } catch {
    return null;
  }
}

/** Pure: turn captures + store facts into audience signals (exported for tests). */
export function signalsFromCaptures(
  store: { domain: string; platform: string; currency: string | null; detectedApps: unknown },
  captures: CaptureLike[],
): AudienceSignals {
  const texts: string[] = [];
  const products: AudienceSignals['products'] = [];
  let currency = store.currency ?? null;
  let country: string | null = null;
  let locale: string | null = null;
  for (const c of captures) {
    const d = c.dom;
    if (d) {
      texts.push(
        [d.title ?? '', ...(d.headings ?? []).map((h) => h.text ?? ''), d.bodyText ?? '']
          .join('\n')
          .slice(0, MAX_TEXT_CHARS),
      );
      currency ??= d.shopify?.currency ?? null;
      country ??= d.shopify?.country ?? null;
      locale ??= d.shopify?.locale ?? d.lang ?? null;
    }
    currency ??= c.cart?.currency ?? null;
    const p = c.product;
    if (p?.title && !products.some((x) => x.title === p.title)) {
      products.push({
        title: p.title,
        // ProductSummary prices are minor units.
        price: typeof p.price === 'number' ? p.price / 100 : null,
        compareAtPrice: typeof p.compareAtPrice === 'number' ? p.compareAtPrice / 100 : null,
        productType: p.productType ?? null,
        vendor: p.vendor ?? null,
      });
      texts.push([p.descriptionText ?? '', ...(p.tags ?? [])].join('\n').slice(0, MAX_TEXT_CHARS));
    }
  }
  const apps = Array.isArray(store.detectedApps)
    ? store.detectedApps
        .map((a) =>
          a && typeof a === 'object' && 'name' in a ? String((a as { name: unknown }).name) : '',
        )
        .filter(Boolean)
    : [];
  return {
    domain: store.domain,
    platform: store.platform,
    currency,
    country,
    locale,
    texts,
    products,
    apps: [...new Set(apps)],
  };
}

/** Pure: captures → the page shape the SEO/analytics signal checks read (exported for tests). */
export function pagesFromCaptures(
  captures: Array<CaptureLike & { pageType: string }>,
): CapturedPage[] {
  return captures.map((c) => ({
    pageType: c.pageType,
    url: c.url ?? '',
    title: c.dom?.title ?? null,
    html: c.dom?.html ?? null,
    lang: c.dom?.lang ?? null,
    headings: (c.dom?.headings ?? []).map((h) => ({ level: h.level ?? 0, text: h.text ?? '' })),
    jsonLd: c.dom?.jsonLd ?? [],
    scriptHosts: c.dom?.scriptHosts ?? [],
    scriptSrcs: c.dom?.scriptSrcs ?? [],
    ...(c.pixelHits ? { pixelHits: c.pixelHits } : {}),
    images: (c.dom?.elements ?? [])
      .filter((e) => e.tag === 'img' && e.visible !== false)
      .map((e) => ({ alt: e.alt ?? null })),
  }));
}

export interface CaptureInsights {
  audience: AudienceProfile;
  signals: SiteSignals;
  /** Per-pixel installed / firing / missing status. */
  pixels: PixelAudit;
  /** Primary market, its preferred payment methods (seen or not) and country practices. */
  markets: MarketInsights;
  /**
   * Per-country report when the merchant sells / split-tests in several countries (main market
   * first); null for single-market audits.
   */
  multiMarket: MultiMarketInsights | null;
}

/** Merchant-reported market shares stored as JSON ({ "US": 65, ... }); invalid entries dropped. */
function parseShares(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^[A-Z]{2}$/.test(k) && typeof v === 'number' && v >= 0 && v <= 100) out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Text the market module searches for payment icons, scripts and cross-border hints. */
export function marketHaystack(captures: CaptureLike[]): string {
  return captures
    .map((c) => [c.dom?.html ?? '', c.dom?.bodyText ?? '', ...(c.dom?.scriptSrcs ?? [])].join('\n'))
    .join('\n');
}

/**
 * Audience hypotheses + SEO/analytics signals for a finished audit, from one read of the stored
 * page captures. Null when the audit is not finished or no capture could be read (old audits
 * whose storage expired) — the report then says the data is unavailable instead of guessing.
 */
/** Prices in US dollars when the store sells in another currency and a rate exists (ADR-017). */
async function usdDisplay(signals: AudienceSignals): Promise<AudienceSignals['usd']> {
  const currency = signals.currency?.toUpperCase();
  if (!currency || currency === 'USD') return null;
  const rates = await usdRatesFor(currency);
  const per = unitsPerUsd(currency, rates);
  return per === null ? null : { unitsPerUsd: per, note: conversionNote(currency, rates) };
}

export async function loadCaptureInsights(auditId: string): Promise<CaptureInsights | null> {
  const audit = await db().audit.findUnique({
    where: { id: auditId },
    select: {
      status: true,
      targetMarket: true,
      additionalMarkets: true,
      marketShares: true,
      store: { select: { domain: true, platform: true, currency: true, detectedApps: true } },
      findings: {
        where: { status: { in: ['fail', 'warning'] } },
        select: { checkId: true, title: true },
      },
      pages: {
        where: { pageType: { in: [...PAGE_PRIORITY] }, captureKey: { not: null } },
        select: { pageType: true, device: true, captureKey: true, url: true },
      },
    },
  });
  if (!audit || audit.status !== 'done') return null;
  // One capture per page type, mobile first (mobile and desktop text is the same content).
  const chosen = PAGE_PRIORITY.map(
    (t) =>
      audit.pages.find((p) => p.pageType === t && p.device === 'mobile') ??
      audit.pages.find((p) => p.pageType === t),
  ).filter((p): p is NonNullable<typeof p> => Boolean(p?.captureKey));
  type Located = CaptureLike & { pageType: string; url: string };
  const fetched = await Promise.all(
    chosen.map(async (p): Promise<Located | null> => {
      const c = await fetchCapture(p.captureKey as string);
      return c ? { ...c, pageType: String(p.pageType), url: c.url ?? p.url } : null;
    }),
  );
  const captures = fetched.filter((c): c is Located => c !== null);
  if (captures.length === 0) return null;
  const audienceSignals = signalsFromCaptures(audit.store, captures);
  const markets = buildMarketInsights({
    targetMarket: audit.targetMarket,
    country: audienceSignals.country,
    currency: audienceSignals.currency,
    locale: audienceSignals.locale,
    haystack: marketHaystack(captures),
  });
  const extra = audit.additionalMarkets ?? [];
  const mainCode = markets.market?.code ?? null;
  return {
    audience: buildAudienceProfile({ ...audienceSignals, usd: await usdDisplay(audienceSignals) }),
    signals: buildSiteSignals(pagesFromCaptures(captures)),
    pixels: buildPixelAudit(pagesFromCaptures(captures)),
    markets,
    multiMarket:
      extra.length > 0
        ? buildMultiMarketInsights({
            markets: [...(mainCode ? [mainCode] : []), ...extra],
            haystack: marketHaystack(captures),
            html: captures.map((c) => c.dom?.html ?? '').join('\n'),
            country: audienceSignals.country,
            currency: audienceSignals.currency,
            locale: audienceSignals.locale,
            failing: audit.findings,
            shares: parseShares(audit.marketShares),
          })
        : null,
  };
}
