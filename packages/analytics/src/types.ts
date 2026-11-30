/**
 * Analytics data model (Growth Suite Phase 1).
 *
 * Every provider (demo, GA4, Shopify Admin, WooCommerce) produces the same *raw* shape
 * (`RawAnalytics` / `RawDemographics`); the pure builders in `metrics.ts` and `demographics.ts`
 * turn it into the snapshot the dashboards render. That keeps the math, the insight lines and
 * the UI identical whatever the data source is, and makes the math unit-testable.
 */

/** Where the numbers came from. `demo` is always labelled as such in the UI. */
export type DataSource = 'demo' | 'ga4' | 'shopify' | 'woocommerce';

/** Inclusive calendar range in the store's time zone, ISO dates (YYYY-MM-DD). */
export interface DateRange {
  start: string;
  end: string;
}

export type RangePreset = '7d' | '28d' | '90d';

/** One day of store activity. Counts are integers; revenue is in major currency units. */
export interface DailyPoint {
  date: string;
  sessions: number;
  users: number;
  /** Sessions with at least one engagement signal (GA4 "engaged session"). */
  engagedSessions: number;
  productViews: number;
  addToCarts: number;
  checkouts: number;
  orders: number;
  revenue: number;
}

/** Sessions/orders/revenue for one value of a dimension (channel, device, landing page…). */
export interface RawBreakdownRow {
  key: string;
  label: string;
  sessions: number;
  orders: number;
  revenue: number;
  /** Sessions that ended without engagement; optional because not every source reports it. */
  bouncedSessions?: number;
}

export interface RawProductRow {
  key: string;
  name: string;
  views: number;
  addToCarts: number;
  purchases: number;
  revenue: number;
}

export interface RawAnalytics {
  source: DataSource;
  currency: string;
  range: DateRange;
  /** Same-length period immediately before `range`; null when comparison is off. */
  compareRange: DateRange | null;
  current: DailyPoint[];
  previous: DailyPoint[] | null;
  landingPages: RawBreakdownRow[];
  products: RawProductRow[];
  channels: RawBreakdownRow[];
  devices: RawBreakdownRow[];
}

export type KpiKey =
  | 'sessions'
  | 'users'
  | 'conversionRate'
  | 'aov'
  | 'revenue'
  | 'addToCartRate'
  | 'cartAbandonmentRate'
  | 'engagementRate'
  | 'bounceRate';

export type ValueFormat = 'number' | 'percent' | 'currency';

export interface Kpi {
  key: KpiKey;
  label: string;
  value: number;
  /** Value in the comparison period; null when comparison is off or there was no data. */
  previous: number | null;
  /** Relative change (0.12 = +12%); null when there is nothing to compare against. */
  delta: number | null;
  format: ValueFormat;
  /** Which direction is an improvement (cart abandonment and bounce: down). */
  goodDirection: 'up' | 'down';
}

/** Period totals and the ratios derived from them. Ratios are fractions (0.021 = 2.1%). */
export interface Totals {
  sessions: number;
  users: number;
  engagedSessions: number;
  productViews: number;
  addToCarts: number;
  checkouts: number;
  orders: number;
  revenue: number;
  conversionRate: number;
  aov: number;
  addToCartRate: number;
  cartAbandonmentRate: number;
  engagementRate: number;
  bounceRate: number;
}

export type FunnelStepKey = 'sessions' | 'productViews' | 'addToCarts' | 'checkouts' | 'orders';

export interface FunnelStep {
  key: FunnelStepKey;
  label: string;
  count: number;
  /** Share of the previous step that reached this one (1 for the first step). */
  rateFromPrevious: number;
  /** 1 − rateFromPrevious (0 for the first step). */
  dropOff: number;
  /** Share of sessions that reached this step. */
  rateFromStart: number;
}

export interface BreakdownRow {
  key: string;
  label: string;
  sessions: number;
  /** Share of all sessions in the table. */
  share: number;
  orders: number;
  revenue: number;
  cvr: number;
  aov: number;
  bounceRate: number | null;
}

export interface ProductRow {
  key: string;
  name: string;
  views: number;
  addToCarts: number;
  purchases: number;
  revenue: number;
  /** Add-to-cart per product view. */
  addToCartRate: number;
  /** Purchases per product view. */
  cvr: number;
  /** Revenue per purchase. */
  aov: number;
}

/** Chart-ready daily series: current period plus the aligned comparison day (same index). */
export interface SeriesPoint {
  date: string;
  sessions: number;
  revenue: number;
  conversionRate: number;
  previousDate: string | null;
  previousSessions: number | null;
  previousRevenue: number | null;
  previousConversionRate: number | null;
}

export type AnalyticsInsightKey =
  | 'sessions'
  | 'revenue'
  | 'conversionRate'
  | 'funnel'
  | 'landingPages'
  | 'products'
  | 'channels'
  | 'devices';

export interface AnalyticsSnapshot {
  source: DataSource;
  currency: string;
  range: DateRange;
  compareRange: DateRange | null;
  totals: Totals;
  previousTotals: Totals | null;
  kpis: Kpi[];
  series: SeriesPoint[];
  funnel: FunnelStep[];
  landingPages: BreakdownRow[];
  products: ProductRow[];
  channels: BreakdownRow[];
  devices: BreakdownRow[];
  /** One plain-English takeaway per chart/table, computed from the data above. */
  insights: Record<AnalyticsInsightKey, string>;
}

// ---------------------------------------------------------------------------------------------
// Demographics

export type DemographicDimension =
  | 'age'
  | 'gender'
  | 'country'
  | 'region'
  | 'city'
  | 'userType'
  | 'device'
  | 'browser'
  | 'os'
  | 'interest';

export type RawSegmentRow = RawBreakdownRow & {
  parts: Partial<Record<DemographicDimension, string>>;
};

export interface RawDemographics {
  source: DataSource;
  currency: string;
  range: DateRange;
  /** Per-dimension rows. A missing dimension means the source cannot report it. */
  dimensions: Partial<Record<DemographicDimension, RawBreakdownRow[]>>;
  /** Cross-segments (e.g. device × age) used for best/weakest segment analysis. */
  segments: RawSegmentRow[];
  /**
   * GA4 only reports age, gender and interests with Google signals enabled and above its
   * privacy thresholds; false here renders an explanation instead of a chart.
   */
  availability: { ageGender: boolean; interests: boolean };
}

export interface SegmentRow extends BreakdownRow {
  parts: Partial<Record<DemographicDimension, string>>;
  /** Relative CVR vs the site average (−0.4 = converts 40% below average). */
  cvrVsAverage: number;
}

export interface SegmentCallout {
  segment: SegmentRow;
  kind: 'best' | 'weakest';
  /** Plain-English recommendation derived from the segment's parts and numbers. */
  recommendation: string;
}

export interface DemographicsSnapshot {
  source: DataSource;
  currency: string;
  range: DateRange;
  dimensions: Partial<Record<DemographicDimension, BreakdownRow[]>>;
  segments: SegmentRow[];
  best: SegmentCallout | null;
  weakest: SegmentCallout | null;
  siteCvr: number;
  availability: { ageGender: boolean; interests: boolean };
  insights: Partial<Record<DemographicDimension | 'segments', string>>;
}
