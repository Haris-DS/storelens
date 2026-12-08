import type { ShopifyOrderLite } from './shopify-connect';

/**
 * Data analysis of a store's real orders (last N days) for the dashboard: where sales come
 * from (country, channel), when shoppers buy (weekday, hour in the shop's time zone), how much
 * relies on discounts, how many orders come from returning customers, and refunds — plus plain
 * findings. Totals only: no customer names, emails or addresses are kept.
 */
export interface StoreInsights {
  orders: number;
  revenue: number;
  byCountry: Array<{ code: string; orders: number; revenue: number; share: number }>;
  byChannel: Array<{ channel: string; orders: number; revenue: number; share: number }>;
  /** Monday = 0 … Sunday = 6, in the shop's time zone. */
  byWeekday: Array<{ day: number; orders: number; revenue: number }>;
  /** 0–23, in the shop's time zone. */
  byHour: Array<{ hour: number; orders: number }>;
  /** Share of orders that used a discount (0–1); null when discounts were not fetched. */
  discountedShare: number | null;
  /** Average discount on discounted orders, as a share of the order value (0–1). */
  avgDiscountRate: number | null;
  /** Returning-customer share of orders (0–1); null without customer access. */
  returningShare: number | null;
  /** Refunded share of revenue (0–1). */
  refundRate: number;
  itemsPerOrder: number | null;
  findings: string[];
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const pct = (n: number) => `${Math.round(n * 100)}%`;

const CHANNEL_LABEL: Record<string, string> = {
  web: 'Online store',
  shopify_draft_order: 'Draft orders',
  pos: 'Point of sale',
  iphone: 'Shop app (iOS)',
  android: 'Shop app (Android)',
  shop: 'Shop app',
};

/** Weekday (Mon=0) and hour of a timestamp in a time zone (falls back to UTC). */
function localParts(at: Date, timeZone: string | null): { day: number; hour: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone ?? 'UTC',
      weekday: 'short',
      hour: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(at);
    const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
    return { day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd), hour };
  } catch {
    return { day: (at.getUTCDay() + 6) % 7, hour: at.getUTCHours() };
  }
}

export function computeStoreInsights(
  orders: ShopifyOrderLite[],
  opts: { timeZone?: string | null; countryName?: (code: string) => string } = {},
): StoreInsights {
  const live = orders.filter((o) => !o.cancelled);
  const countries = new Map<string, { orders: number; revenue: number }>();
  const channels = new Map<string, { orders: number; revenue: number }>();
  const weekdays = WEEKDAYS.map((_, day) => ({ day, orders: 0, revenue: 0 }));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  let revenue = 0;
  let refunded = 0;
  let discounted = 0;
  let discountKnown = 0;
  let discountRateSum = 0;
  let returning = 0;
  let customerKnown = 0;
  let items = 0;
  let itemsKnown = 0;

  for (const o of live) {
    const at = new Date(o.createdAt);
    if (Number.isNaN(at.getTime())) continue;
    const total = Number(o.total) || 0;
    const net = total - (Number(o.refunded ?? 0) || 0);
    revenue += net;
    refunded += Number(o.refunded ?? 0) || 0;

    const country = o.country ?? 'unknown';
    const c = countries.get(country) ?? { orders: 0, revenue: 0 };
    c.orders += 1;
    c.revenue += net;
    countries.set(country, c);

    const channel = CHANNEL_LABEL[o.channel ?? ''] ?? (o.channel ? o.channel : 'Other');
    const ch = channels.get(channel) ?? { orders: 0, revenue: 0 };
    ch.orders += 1;
    ch.revenue += net;
    channels.set(channel, ch);

    const { day, hour } = localParts(at, opts.timeZone ?? null);
    const w = weekdays[day];
    if (w) {
      w.orders += 1;
      w.revenue += net;
    }
    const h = hours[hour];
    if (h) h.orders += 1;

    if (o.discount !== undefined) {
      discountKnown += 1;
      const d = Number(o.discount) || 0;
      if (d > 0) {
        discounted += 1;
        const gross = total + d;
        if (gross > 0) discountRateSum += d / gross;
      }
    }
    if (o.customerOrders !== undefined && o.customerOrders !== null) {
      customerKnown += 1;
      if (o.customerOrders > 1) returning += 1;
    }
    if (o.lineItems) {
      itemsKnown += 1;
      items += o.lineItems.reduce((n, li) => n + li.quantity, 0);
    }
  }

  const count = live.length;
  const share = (n: number) => (count > 0 ? round(n / count, 3) : 0);
  const byCountry = [...countries.entries()]
    .map(([code, v]) => ({
      code,
      orders: v.orders,
      revenue: round(v.revenue),
      share: share(v.orders),
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);
  const byChannel = [...channels.entries()]
    .map(([channel, v]) => ({
      channel,
      orders: v.orders,
      revenue: round(v.revenue),
      share: share(v.orders),
    }))
    .sort((a, b) => b.revenue - a.revenue);
  const discountedShare = discountKnown > 0 ? round(discounted / discountKnown, 3) : null;
  const avgDiscountRate = discounted > 0 ? round(discountRateSum / discounted, 3) : null;
  const returningShare = customerKnown > 0 ? round(returning / customerKnown, 3) : null;
  const gross = revenue + refunded;
  const refundRate = gross > 0 ? round(refunded / gross, 3) : 0;
  const itemsPerOrder = itemsKnown > 0 ? round(items / itemsKnown, 1) : null;

  const findings: string[] = [];
  const name = (code: string) =>
    code === 'unknown' ? 'unknown countries' : (opts.countryName?.(code) ?? code);
  if (count >= 10) {
    const top = byCountry[0];
    if (top && top.code !== 'unknown')
      findings.push(
        `${pct(top.share)} of orders ship to ${name(top.code)}${byCountry[1] && byCountry[1].code !== 'unknown' ? `, then ${name(byCountry[1].code)} (${pct(byCountry[1].share)})` : ''}. Prioritise fixes and offers for ${name(top.code)} first.`,
      );
    const bestDay = [...weekdays].sort((a, b) => b.orders - a.orders)[0];
    const worstDay = [...weekdays].sort((a, b) => a.orders - b.orders)[0];
    if (bestDay && worstDay && bestDay.orders > worstDay.orders * 1.5)
      findings.push(
        `${WEEKDAYS[bestDay.day]} is the strongest day (${bestDay.orders} orders) and ${WEEKDAYS[worstDay.day]} the weakest (${worstDay.orders}). Launch emails and offers before the strong day; test a promotion on the weak one.`,
      );
    const peak = [...hours].sort((a, b) => b.orders - a.orders)[0];
    if (peak && peak.orders > 0)
      findings.push(
        `Orders peak around ${String(peak.hour).padStart(2, '0')}:00 shop time — schedule emails, SMS and ad budgets just before it.`,
      );
    if (discountedShare !== null && discountedShare >= 0.5)
      findings.push(
        `${pct(discountedShare)} of orders used a discount${avgDiscountRate ? ` (about ${pct(avgDiscountRate)} off on average)` : ''}. Heavy discount dependence erodes margin; test value-adds (free shipping threshold, bundles, gifts) instead.`,
      );
    if (returningShare !== null)
      findings.push(
        returningShare < 0.2
          ? `Only ${pct(returningShare)} of orders come from returning customers. Post-purchase emails, loyalty and subscriptions are the biggest untapped lever.`
          : `${pct(returningShare)} of orders come from returning customers — retention is working; keep investing in post-purchase flows.`,
      );
    if (refundRate >= 0.08)
      findings.push(
        `${pct(refundRate)} of revenue was refunded. Check sizing info, product photos and descriptions on the most-refunded products.`,
      );
    if (itemsPerOrder !== null && itemsPerOrder < 1.3)
      findings.push(
        `Orders average ${itemsPerOrder} items. Bundles, cross-sells and a free-shipping threshold can raise items per order.`,
      );
  } else if (count > 0) {
    findings.push(
      `Only ${count} order${count === 1 ? '' : 's'} in this period — patterns need at least 10 orders to be meaningful.`,
    );
  }

  return {
    orders: count,
    revenue: round(revenue),
    byCountry,
    byChannel,
    byWeekday: weekdays.map((w) => ({ ...w, revenue: round(w.revenue) })),
    byHour: hours,
    discountedShare,
    avgDiscountRate,
    returningShare,
    refundRate,
    itemsPerOrder,
    findings,
  };
}
