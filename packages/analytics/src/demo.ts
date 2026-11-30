import type {
  DailyPoint,
  DateRange,
  DemographicDimension,
  RawAnalytics,
  RawBreakdownRow,
  RawDemographics,
  RawProductRow,
  RawSegmentRow,
} from './types';
import { eachDay, previousRange } from './range';

/**
 * Deterministic demo data (Growth Suite Phase 1).
 *
 * Shown when a store has no data connection — always labelled "Demo data" in the UI. Values
 * are realistic for a small DTC store (≈1k sessions/day, ~2% CVR, ~$70 AOV, ~70% mobile) and
 * are a pure function of (seed, date): the same day has the same numbers whatever range is
 * selected, so period-over-period deltas are consistent and screenshots reproducible.
 */

// ---------------------------------------------------------------------------------------------
// Seeded randomness

/** cyrb53-style 32-bit string hash. */
export function hashString(s: string): number {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return h1 >>> 0;
}

/** mulberry32 PRNG: fast, deterministic, good enough for synthetic metrics. */
export function seededRandom(seed: string): () => number {
  let a = hashString(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform value in [base·(1−spread), base·(1+spread)]. */
function jitter(rand: () => number, base: number, spread: number): number {
  return base * (1 + (rand() * 2 - 1) * spread);
}

// ---------------------------------------------------------------------------------------------
// Store profile: per-store constants derived from the seed so two demo stores differ.

interface StoreProfile {
  baseSessions: number;
  baseAov: number;
  /** Daily growth rate (0.0008 ≈ +2.4%/month). */
  trend: number;
}

function profileFor(seed: string): StoreProfile {
  const r = seededRandom(`profile:${seed}`);
  return {
    baseSessions: Math.round(800 + r() * 700),
    baseAov: Math.round((58 + r() * 24) * 100) / 100,
    trend: 0.0004 + r() * 0.0008,
  };
}

/** Sun..Sat traffic multipliers (weekend peaks are typical for DTC). */
const WEEKDAY = [1.12, 0.95, 0.93, 0.96, 1.0, 1.05, 1.15] as const;
const EPOCH = Date.UTC(2025, 0, 1);

/** One deterministic day of activity for a store. */
export function demoDay(seed: string, date: string): DailyPoint {
  const p = profileFor(seed);
  const r = seededRandom(`day:${seed}:${date}`);
  const t = new Date(`${date}T00:00:00Z`);
  const dayIndex = Math.round((t.getTime() - EPOCH) / 86_400_000);
  // ~3% of days are promo days: more traffic and a better funnel.
  const promo = r() < 0.03;
  const sessions = Math.max(
    0,
    Math.round(
      p.baseSessions *
        (WEEKDAY[t.getUTCDay()] ?? 1) *
        Math.max(0.5, 1 + p.trend * dayIndex) *
        jitter(r, 1, 0.1) *
        (promo ? 1.6 : 1),
    ),
  );
  const productViews = Math.round(sessions * jitter(r, 0.6, 0.05));
  const addToCarts = Math.round(productViews * jitter(r, promo ? 0.16 : 0.135, 0.1));
  const checkouts = Math.round(addToCarts * jitter(r, 0.56, 0.06));
  const orders = Math.round(checkouts * jitter(r, 0.48, 0.07));
  const revenue = Math.round(orders * jitter(r, p.baseAov, 0.08) * 100) / 100;
  return {
    date,
    sessions,
    users: Math.round(sessions * jitter(r, 0.82, 0.03)),
    engagedSessions: Math.round(sessions * jitter(r, 0.58, 0.05)),
    productViews,
    addToCarts,
    checkouts,
    orders,
    revenue,
  };
}

// ---------------------------------------------------------------------------------------------
// Allocation of period totals across a dimension

export interface SegmentSpec {
  key: string;
  label: string;
  /** Relative share of sessions (normalised). */
  share: number;
  /** CVR relative to the site average. */
  cvr: number;
  /** AOV relative to the site average. */
  aov?: number;
  /** Bounce rate relative to the site average. */
  bounce?: number;
}

export interface AllocationTotals {
  sessions: number;
  orders: number;
  revenue: number;
  bounceRate: number;
}

/**
 * Split period totals across segments so the rows add up to the totals (sessions, orders and
 * revenue are allocated by normalised weights; rounding remainders land on the largest row).
 * Multipliers get a small per-store jitter so demo stores do not all look identical.
 */
export function allocate(
  totals: AllocationTotals,
  specs: readonly SegmentSpec[],
  seed: string,
): RawBreakdownRow[] {
  if (specs.length === 0) return [];
  const r = seededRandom(`alloc:${seed}`);
  const s = specs.map((x) => ({
    ...x,
    share: jitter(r, x.share, 0.08),
    cvr: jitter(r, x.cvr, 0.08),
    aov: jitter(r, x.aov ?? 1, 0.04),
    bounce: x.bounce ?? 1,
  }));
  const shareSum = s.reduce((a, x) => a + x.share, 0);
  const orderW = s.map((x) => x.share * x.cvr);
  const orderSum = orderW.reduce((a, b) => a + b, 0) || 1;
  const rows = s.map((x, i) => {
    const sessions = Math.round((totals.sessions * x.share) / shareSum);
    const orders = Math.round((totals.orders * (orderW[i] ?? 0)) / orderSum);
    return {
      key: x.key,
      label: x.label,
      sessions,
      orders,
      revenueWeight: orders * x.aov,
      bouncedSessions: Math.round(sessions * Math.min(0.95, totals.bounceRate * x.bounce)),
    };
  });
  const revW = rows.reduce((a, x) => a + x.revenueWeight, 0) || 1;
  const out: RawBreakdownRow[] = rows.map(({ revenueWeight, ...row }) => ({
    ...row,
    revenue: Math.round(((totals.revenue * revenueWeight) / revW) * 100) / 100,
  }));
  // Rounding remainders go on the largest row so columns sum exactly to the totals.
  let largest = out[0];
  for (const row of out) if (largest && row.sessions > largest.sessions) largest = row;
  if (largest) {
    largest.sessions += totals.sessions - out.reduce((a, x) => a + x.sessions, 0);
    largest.orders = Math.max(
      0,
      largest.orders + totals.orders - out.reduce((a, x) => a + x.orders, 0),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Dimension specs

const CHANNELS: SegmentSpec[] = [
  { key: 'organic_search', label: 'Organic Search', share: 0.31, cvr: 1.1, bounce: 0.9 },
  { key: 'paid_social', label: 'Paid Social', share: 0.24, cvr: 0.6, aov: 0.92, bounce: 1.3 },
  { key: 'direct', label: 'Direct', share: 0.17, cvr: 1.35, bounce: 0.85 },
  { key: 'paid_search', label: 'Paid Search', share: 0.12, cvr: 1.2, bounce: 0.95 },
  { key: 'email', label: 'Email', share: 0.07, cvr: 2.4, aov: 1.08, bounce: 0.6 },
  { key: 'referral', label: 'Referral', share: 0.05, cvr: 0.9 },
  { key: 'organic_social', label: 'Organic Social', share: 0.04, cvr: 0.55, bounce: 1.25 },
];

const DEVICES: SegmentSpec[] = [
  { key: 'mobile', label: 'Mobile', share: 0.71, cvr: 0.72, aov: 0.93, bounce: 1.12 },
  { key: 'desktop', label: 'Desktop', share: 0.25, cvr: 1.85, aov: 1.12, bounce: 0.75 },
  { key: 'tablet', label: 'Tablet', share: 0.04, cvr: 1.0, aov: 1.0, bounce: 1.0 },
];

const LANDING_PAGES: SegmentSpec[] = [
  { key: '/', label: '/ (Home)', share: 0.36, cvr: 0.9 },
  { key: '/collections/all', label: '/collections/all', share: 0.14, cvr: 1.1 },
  {
    key: '/products/everyday-linen-shirt',
    label: '/products/everyday-linen-shirt',
    share: 0.12,
    cvr: 1.6,
  },
  { key: '/collections/new-arrivals', label: '/collections/new-arrivals', share: 0.1, cvr: 1.0 },
  {
    key: '/products/merino-crew-sweater',
    label: '/products/merino-crew-sweater',
    share: 0.08,
    cvr: 1.4,
  },
  {
    key: '/blogs/journal/how-to-layer',
    label: '/blogs/journal/how-to-layer',
    share: 0.09,
    cvr: 0.25,
    bounce: 1.4,
  },
  { key: '/collections/sale', label: '/collections/sale', share: 0.07, cvr: 1.3 },
  { key: '/pages/about', label: '/pages/about', share: 0.04, cvr: 0.5 },
];

/** name, relative view share, relative view→purchase, unit price. */
const PRODUCTS: Array<[string, number, number, number]> = [
  ['Everyday Linen Shirt', 0.18, 1.2, 68],
  ['Merino Crew Sweater', 0.14, 1.1, 98],
  ['Relaxed Chino Trouser', 0.12, 0.95, 78],
  ['Organic Cotton Tee (3-pack)', 0.11, 1.35, 54],
  ['Waxed Canvas Jacket', 0.1, 0.45, 189],
  ['Wool Beanie', 0.08, 1.25, 32],
  ['Leather Card Wallet', 0.07, 1.1, 45],
  ['Selvedge Denim Jean', 0.07, 0.8, 128],
  ['Ribbed Socks (5-pack)', 0.07, 1.4, 24],
  ['Canvas Tote Bag', 0.06, 1.0, 38],
];

const DEMOGRAPHIC_SPECS: Record<DemographicDimension, SegmentSpec[]> = {
  age: [
    { key: '18-24', label: '18–24', share: 0.17, cvr: 0.7, aov: 0.82 },
    { key: '25-34', label: '25–34', share: 0.33, cvr: 1.05, aov: 0.97 },
    { key: '35-44', label: '35–44', share: 0.23, cvr: 1.2, aov: 1.08 },
    { key: '45-54', label: '45–54', share: 0.14, cvr: 1.15, aov: 1.12 },
    { key: '55-64', label: '55–64', share: 0.08, cvr: 0.95, aov: 1.1 },
    { key: '65+', label: '65+', share: 0.05, cvr: 0.7, aov: 1.05 },
  ],
  gender: [
    { key: 'female', label: 'Female', share: 0.58, cvr: 1.1, aov: 0.97 },
    { key: 'male', label: 'Male', share: 0.4, cvr: 0.88, aov: 1.05 },
    { key: 'unknown', label: 'Unknown', share: 0.02, cvr: 0.9 },
  ],
  country: [
    { key: 'US', label: 'United States', share: 0.52, cvr: 1.1, aov: 1.0 },
    { key: 'GB', label: 'United Kingdom', share: 0.12, cvr: 1.0, aov: 0.95 },
    { key: 'CA', label: 'Canada', share: 0.1, cvr: 0.9, aov: 1.02 },
    { key: 'AU', label: 'Australia', share: 0.07, cvr: 0.75, aov: 1.1 },
    { key: 'DE', label: 'Germany', share: 0.05, cvr: 0.55, aov: 1.05 },
    { key: 'NL', label: 'Netherlands', share: 0.03, cvr: 0.7 },
    { key: 'FR', label: 'France', share: 0.03, cvr: 0.5 },
    { key: 'other', label: 'Other', share: 0.08, cvr: 0.4 },
  ],
  region: [
    { key: 'california', label: 'California', share: 0.12, cvr: 1.15 },
    { key: 'england', label: 'England', share: 0.1, cvr: 1.0 },
    { key: 'new-york', label: 'New York', share: 0.08, cvr: 1.2 },
    { key: 'texas', label: 'Texas', share: 0.07, cvr: 1.0 },
    { key: 'ontario', label: 'Ontario', share: 0.06, cvr: 0.9 },
    { key: 'florida', label: 'Florida', share: 0.05, cvr: 1.05 },
    { key: 'new-south-wales', label: 'New South Wales', share: 0.04, cvr: 0.75 },
    { key: 'other', label: 'Other', share: 0.48, cvr: 0.95 },
  ],
  city: [
    { key: 'new-york', label: 'New York', share: 0.06, cvr: 1.2 },
    { key: 'london', label: 'London', share: 0.06, cvr: 1.05 },
    { key: 'los-angeles', label: 'Los Angeles', share: 0.05, cvr: 1.1 },
    { key: 'toronto', label: 'Toronto', share: 0.04, cvr: 0.9 },
    { key: 'chicago', label: 'Chicago', share: 0.03, cvr: 1.15 },
    { key: 'sydney', label: 'Sydney', share: 0.03, cvr: 0.75 },
    { key: 'san-francisco', label: 'San Francisco', share: 0.03, cvr: 1.25 },
    { key: 'other', label: 'Other', share: 0.7, cvr: 0.97 },
  ],
  userType: [
    { key: 'new', label: 'New visitors', share: 0.72, cvr: 0.62, aov: 0.95, bounce: 1.15 },
    {
      key: 'returning',
      label: 'Returning visitors',
      share: 0.28,
      cvr: 1.95,
      aov: 1.08,
      bounce: 0.6,
    },
  ],
  device: DEVICES,
  browser: [
    { key: 'chrome', label: 'Chrome', share: 0.48, cvr: 1.08 },
    { key: 'safari', label: 'Safari', share: 0.38, cvr: 0.9 },
    { key: 'edge', label: 'Edge', share: 0.05, cvr: 1.2 },
    { key: 'samsung', label: 'Samsung Internet', share: 0.05, cvr: 0.6 },
    { key: 'firefox', label: 'Firefox', share: 0.04, cvr: 0.95 },
  ],
  os: [
    { key: 'ios', label: 'iOS', share: 0.44, cvr: 0.85 },
    { key: 'android', label: 'Android', share: 0.3, cvr: 0.6 },
    { key: 'windows', label: 'Windows', share: 0.16, cvr: 1.7 },
    { key: 'macos', label: 'macOS', share: 0.09, cvr: 2.0 },
    { key: 'other', label: 'Other', share: 0.01, cvr: 0.8 },
  ],
  interest: [
    { key: 'apparel', label: 'Apparel & Accessories', share: 0.3, cvr: 1.3 },
    { key: 'value', label: 'Value Shoppers', share: 0.18, cvr: 0.8 },
    { key: 'fashion', label: 'Fashionistas', share: 0.16, cvr: 1.15 },
    { key: 'sports', label: 'Outdoor Enthusiasts', share: 0.14, cvr: 0.9 },
    { key: 'home', label: 'Home Decor Enthusiasts', share: 0.12, cvr: 0.95 },
    { key: 'travel', label: 'Travel Buffs', share: 0.1, cvr: 0.85 },
  ],
};

// ---------------------------------------------------------------------------------------------
// Public providers

export interface DemoQuery {
  /** Usually the store id or domain; any stable string. */
  seed: string;
  range: DateRange;
  compare: boolean;
  currency?: string;
}

function periodTotals(points: DailyPoint[]): AllocationTotals & { productViews: number } {
  const sessions = points.reduce((a, p) => a + p.sessions, 0);
  const engaged = points.reduce((a, p) => a + p.engagedSessions, 0);
  return {
    sessions,
    orders: points.reduce((a, p) => a + p.orders, 0),
    revenue: Math.round(points.reduce((a, p) => a + p.revenue, 0) * 100) / 100,
    productViews: points.reduce((a, p) => a + p.productViews, 0),
    bounceRate: sessions > 0 ? 1 - engaged / sessions : 0,
  };
}

function demoProducts(
  seed: string,
  productViews: number,
  orders: number,
  revenue: number,
): RawProductRow[] {
  const r = seededRandom(`products:${seed}`);
  // ~1.3 units per order; revenue per product scaled so the table sums to store revenue.
  const units = orders * 1.3;
  const rows = PRODUCTS.map(([name, viewShare, conv, price]) => ({
    name,
    views: Math.round(productViews * jitter(r, viewShare, 0.1)),
    purchaseW: viewShare * conv,
    price,
    atc: jitter(r, 0.135 * Math.sqrt(conv), 0.05),
  }));
  const wSum = rows.reduce((a, x) => a + x.purchaseW, 0);
  const withUnits = rows.map((x) => ({
    ...x,
    purchases: Math.round((units * x.purchaseW) / wSum),
  }));
  const rawRev = withUnits.reduce((a, x) => a + x.purchases * x.price, 0) || 1;
  return withUnits.map((x) => ({
    key: x.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, ''),
    name: x.name,
    views: x.views,
    addToCarts: Math.max(x.purchases, Math.round(x.views * x.atc)),
    purchases: x.purchases,
    revenue: Math.round(((revenue * x.purchases * x.price) / rawRev) * 100) / 100,
  }));
}

export function demoAnalytics(q: DemoQuery): RawAnalytics {
  const current = eachDay(q.range).map((d) => demoDay(q.seed, d));
  const compareRange = q.compare ? previousRange(q.range) : null;
  const previous = compareRange ? eachDay(compareRange).map((d) => demoDay(q.seed, d)) : null;
  const t = periodTotals(current);
  return {
    source: 'demo',
    currency: q.currency ?? 'USD',
    range: q.range,
    compareRange,
    current,
    previous,
    landingPages: allocate(t, LANDING_PAGES, `${q.seed}:landing`),
    products: demoProducts(q.seed, t.productViews, t.orders, t.revenue),
    channels: allocate(t, CHANNELS, `${q.seed}:channels`),
    devices: allocate(t, DEVICES, `${q.seed}:devices`),
  };
}

/** Device × age cross-segments — the table the best/weakest callouts come from. */
function demoSegments(seed: string, t: AllocationTotals): RawSegmentRow[] {
  const specs: SegmentSpec[] = [];
  const parts = new Map<string, RawSegmentRow['parts']>();
  for (const d of DEVICES) {
    for (const a of DEMOGRAPHIC_SPECS.age) {
      const key = `${d.key}|${a.key}`;
      specs.push({
        key,
        label: `${d.label} · ${a.label}`,
        share: d.share * a.share,
        cvr: d.cvr * a.cvr,
        aov: (d.aov ?? 1) * (a.aov ?? 1),
      });
      parts.set(key, { device: d.key, age: a.key });
    }
  }
  return allocate(t, specs, `${seed}:segments`).map((row) => ({
    ...row,
    parts: parts.get(row.key) ?? {},
  }));
}

export function demoDemographics(q: Omit<DemoQuery, 'compare'>): RawDemographics {
  const current = eachDay(q.range).map((d) => demoDay(q.seed, d));
  const t = periodTotals(current);
  const dimensions: RawDemographics['dimensions'] = {};
  for (const [dim, specs] of Object.entries(DEMOGRAPHIC_SPECS) as Array<
    [DemographicDimension, SegmentSpec[]]
  >)
    dimensions[dim] = allocate(t, specs, `${q.seed}:${dim}`);
  return {
    source: 'demo',
    currency: q.currency ?? 'USD',
    range: q.range,
    dimensions,
    segments: demoSegments(q.seed, t),
    availability: { ageGender: true, interests: true },
  };
}
