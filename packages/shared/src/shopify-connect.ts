import { unitsPerUsd, type UsdRates } from './money';
import type { StoreInsights } from './store-insights';
/**
 * Shopify connection helpers that are safe anywhere (no Node APIs): shop-domain validation and
 * the performance snapshot computed from Admin API orders.
 */

const SHOP_RE = /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/;

/**
 * Accepts "acme", "acme.myshopify.com", "https://acme.myshopify.com/admin" or
 * "admin.shopify.com/store/acme" and returns "acme.myshopify.com" (or null when invalid).
 * Custom domains (acme.com) cannot be used for OAuth — Shopify needs the myshopify domain.
 */
export function normalizeShopDomain(input: string): string | null {
  let v = input.trim().toLowerCase();
  if (!v) return null;
  const admin = /admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/.exec(v);
  if (admin?.[1]) v = `${admin[1]}.myshopify.com`;
  v = v.replace(/^https?:\/\//, '').split(/[/?#]/)[0] ?? '';
  if (/^[a-z0-9][a-z0-9-]*$/.test(v)) v = `${v}.myshopify.com`;
  return SHOP_RE.test(v) ? v : null;
}

export function isValidShopDomain(shop: string | null | undefined): shop is string {
  return typeof shop === 'string' && SHOP_RE.test(shop);
}

/** Minimal order shape read from the Admin GraphQL API. */
export interface ShopifyOrderLite {
  createdAt: string;
  /** Total in the shop currency (string from the API). */
  total: string;
  /** Refunded amount in the shop currency. */
  refunded?: string;
  cancelled?: boolean;
  lineItems?: Array<{ title: string; quantity: number; total: string }>;
  /** Shipping country (ISO code), when available. */
  country?: string | null;
  /** Sales channel / source (e.g. web, pos, shopify_draft_order). */
  channel?: string | null;
  /** Total discounts on the order in the shop currency. */
  discount?: string;
  /** The customer's lifetime order count (needs read_customers); >1 = returning. */
  customerOrders?: number | null;
}

export interface StoreSnapshot {
  rangeDays: number;
  currency: string;
  orders: number;
  revenue: number;
  aov: number | null;
  refunds: number;
  /** One point per day, oldest first (YYYY-MM-DD). */
  daily: Array<{ date: string; revenue: number; orders: number }>;
  topProducts: Array<{ title: string; revenue: number; quantity: number }>;
  /** Previous period of the same length, for change percentages (null when not fetched). */
  previous: { revenue: number; orders: number } | null;
  /** True when more orders existed than were fetched (figures are a lower bound). */
  truncated: boolean;
  computedAt: string;
  /** Data analysis of the same orders (countries, channels, timing, discounts, returning). */
  insights?: StoreInsights;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The snapshot with every amount in US dollars (ADR-017): revenue, AOV, refunds, the daily
 * series, top products, the previous period and the order insights. Shares, counts and
 * percentage changes are unaffected. `convertedFrom` names the original currency; it is null,
 * and the snapshot unchanged, when it already was in dollars or there is no rate for it.
 */
export function snapshotInUsd(
  snap: StoreSnapshot,
  rates: UsdRates | null | undefined,
): { snap: StoreSnapshot; convertedFrom: string | null } {
  const from = snap.currency.toUpperCase();
  const per = from === 'USD' ? null : unitsPerUsd(from, rates);
  if (per === null) return { snap, convertedFrom: null };
  const usd = (n: number) => round2(n / per);
  const { insights } = snap;
  return {
    convertedFrom: from,
    snap: {
      ...snap,
      currency: 'USD',
      revenue: usd(snap.revenue),
      aov: snap.aov == null ? null : usd(snap.aov),
      refunds: usd(snap.refunds),
      daily: snap.daily.map((d) => ({ ...d, revenue: usd(d.revenue) })),
      topProducts: snap.topProducts.map((p) => ({ ...p, revenue: usd(p.revenue) })),
      previous: snap.previous ? { ...snap.previous, revenue: usd(snap.previous.revenue) } : null,
      ...(insights
        ? {
            insights: {
              ...insights,
              revenue: usd(insights.revenue),
              byCountry: insights.byCountry.map((r) => ({ ...r, revenue: usd(r.revenue) })),
              byChannel: insights.byChannel.map((r) => ({ ...r, revenue: usd(r.revenue) })),
              byWeekday: insights.byWeekday.map((r) => ({ ...r, revenue: usd(r.revenue) })),
            },
          }
        : {}),
    },
  };
}
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Revenue, orders, AOV, daily series and top products for the last `rangeDays` days. */
export function computeStoreSnapshot(
  orders: ShopifyOrderLite[],
  opts: {
    rangeDays: number;
    currency: string;
    now?: Date;
    truncated?: boolean;
    previous?: { revenue: number; orders: number } | null;
  },
): StoreSnapshot {
  const now = opts.now ?? new Date();
  const start = new Date(now.getTime() - opts.rangeDays * 86_400_000);
  const days = new Map<string, { revenue: number; orders: number }>();
  for (let i = opts.rangeDays - 1; i >= 0; i--)
    days.set(dayKey(new Date(now.getTime() - i * 86_400_000)), { revenue: 0, orders: 0 });

  let revenue = 0;
  let refunds = 0;
  let count = 0;
  const products = new Map<string, { revenue: number; quantity: number }>();
  for (const o of orders) {
    const at = new Date(o.createdAt);
    if (Number.isNaN(at.getTime()) || at < start || at > now || o.cancelled) continue;
    const total = Number(o.total) || 0;
    const refunded = Number(o.refunded ?? 0) || 0;
    revenue += total - refunded;
    refunds += refunded;
    count += 1;
    const d = days.get(dayKey(at));
    if (d) {
      d.revenue += total - refunded;
      d.orders += 1;
    }
    for (const li of o.lineItems ?? []) {
      const p = products.get(li.title) ?? { revenue: 0, quantity: 0 };
      p.revenue += Number(li.total) || 0;
      p.quantity += li.quantity;
      products.set(li.title, p);
    }
  }
  return {
    rangeDays: opts.rangeDays,
    currency: opts.currency,
    orders: count,
    revenue: round2(revenue),
    aov: count ? round2(revenue / count) : null,
    refunds: round2(refunds),
    daily: [...days.entries()].map(([date, v]) => ({
      date,
      revenue: round2(v.revenue),
      orders: v.orders,
    })),
    topProducts: [...products.entries()]
      .map(([title, v]) => ({ title, revenue: round2(v.revenue), quantity: v.quantity }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5),
    previous: opts.previous ?? null,
    truncated: Boolean(opts.truncated),
    computedAt: now.toISOString(),
  };
}

/** Percentage change, or null when there is no baseline. */
export function pctChange(current: number, previous: number | null | undefined): number | null {
  if (previous == null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
