/**
 * Domain constants shared by the web app, worker and check library.
 * Keep enums here as `as const` tuples; zod schemas in ./schemas derive from them.
 */

export const AUDIT_STATUSES = [
  'queued',
  'crawling',
  'analyzing',
  'scoring',
  'done',
  'failed',
] as const;
export type AuditStatus = (typeof AUDIT_STATUSES)[number];

/** `landing`: any other store page the merchant pasted (blog post, /pages/…), audited first. */
export const PAGE_TYPES = [
  'home',
  'collection',
  'product',
  'cart',
  'cart_drawer',
  'landing',
] as const;
export type PageType = (typeof PAGE_TYPES)[number];

export const DEVICES = ['mobile', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];

export const FINDING_STATUSES = ['pass', 'fail', 'warning', 'not_detectable'] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const CHECK_METHODS = ['rule', 'llm', 'hybrid'] as const;
export type CheckMethod = (typeof CHECK_METHODS)[number];

export const PLATFORMS = [
  'shopify',
  'woocommerce',
  'bigcommerce',
  'squarespace',
  'wix',
  'magento',
  'salla',
  'other',
  'unknown',
] as const;
export type Platform = (typeof PLATFORMS)[number];

/** `'*'` means the check is platform-agnostic and also runs in "Limited audit" mode. */
export const CHECK_APPLIES_TO = ['shopify', '*'] as const;
export type CheckAppliesTo = (typeof CHECK_APPLIES_TO)[number];

export const CHECK_CATEGORIES = [
  'speed',
  'trust',
  'product_page',
  'navigation_discovery',
  'cart_checkout',
  'aov_levers',
  'mobile_ux',
  /** Analytics, heatmaps and A/B testing readiness (shown, not part of the overall score). */
  'measurement',
] as const;
export type CheckCategory = (typeof CHECK_CATEGORIES)[number];

export const CHECK_CATEGORY_LABELS: Record<CheckCategory, string> = {
  speed: 'Speed',
  trust: 'Trust',
  product_page: 'Product Page',
  navigation_discovery: 'Navigation & Discovery',
  cart_checkout: 'Cart & Checkout',
  aov_levers: 'AOV Levers',
  mobile_ux: 'Mobile UX',
  measurement: 'Measurement & testing',
};

export const CHECK_TAGS = ['aov', 'quick_win_candidate', 'trust_risk'] as const;
export type CheckTag = (typeof CHECK_TAGS)[number];

export const PROGRESS_STATES = ['todo', 'in_progress', 'done', 'ignored'] as const;
export type ProgressState = (typeof PROGRESS_STATES)[number];

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'won', 'lost'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const BUDGET_RANGES = [
  'under_500',
  '500_2000',
  '2000_5000',
  '5000_plus',
  'not_sure',
] as const;
export type BudgetRange = (typeof BUDGET_RANGES)[number];

export const BUDGET_RANGE_LABELS: Record<BudgetRange, string> = {
  under_500: 'Under $500',
  '500_2000': '$500 – $2,000',
  '2000_5000': '$2,000 – $5,000',
  '5000_plus': '$5,000+',
  not_sure: 'Not sure yet',
};

/**
 * `superadmin` = platform owner (payments, pricing, settings, staff roles);
 * `admin` = staff (users, audits, plan requests); `user` = customer.
 */
export const USER_ROLES = ['user', 'admin', 'superadmin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Admin console access (admin or super admin). */
export function isStaff(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'superadmin';
}

/** Owner-only areas: payments, pricing, settings, staff roles. */
export function isSuperAdmin(role: string | null | undefined): boolean {
  return role === 'superadmin';
}

/**
 * The role a signed-in account acts with. Staff powers need an active account: a suspended
 * (or pending) staff member is treated as a regular user everywhere until reactivated.
 */
export function effectiveRole(role: UserRole, status: string): UserRole {
  return status === 'active' ? role : 'user';
}

export const PDF_STATUSES = ['queued', 'rendering', 'ready', 'failed'] as const;
export type PdfStatus = (typeof PDF_STATUSES)[number];

/** Audit failure codes written to `Audit.errorCode`. Messages are merchant-facing. */
export const AUDIT_ERROR_CODES = [
  'INVALID_URL',
  'BLOCKED_IP',
  'DNS_FAILED',
  'UNREACHABLE',
  'NOT_HTML',
  'PASSWORD_PROTECTED',
  'BOT_PROTECTED',
  'ROBOTS_DISALLOWED',
  'NO_PRODUCT_FOUND',
  'TIMEOUT',
  'BROWSER_CRASH',
  'STALLED',
  'INTERNAL',
] as const;
export type AuditErrorCode = (typeof AUDIT_ERROR_CODES)[number];

export const AUDIT_ERROR_MESSAGES: Record<AuditErrorCode, string> = {
  INVALID_URL: 'That does not look like a valid store URL. Please check it and try again.',
  BLOCKED_IP: 'We can only audit public websites. This address points to a private network.',
  DNS_FAILED: 'We could not find a website at that address. Please check the spelling.',
  UNREACHABLE: 'The store did not respond. It may be down or blocking automated visitors.',
  NOT_HTML: 'That address did not return a web page.',
  PASSWORD_PROTECTED:
    'This store is password protected. Remove the password in Shopify (Online Store → Preferences) or audit a live store.',
  BOT_PROTECTED:
    'The store is protected by a bot challenge we cannot pass. Allow the StoreLensBot user agent or try again later.',
  ROBOTS_DISALLOWED:
    'The store’s robots.txt asks crawlers not to visit it. Allow StoreLensBot in robots.txt to run an audit.',
  NO_PRODUCT_FOUND: 'We could not find a product page to audit on this store.',
  TIMEOUT: 'The store took too long to load. Please try again in a few minutes.',
  BROWSER_CRASH: 'Our browser ran into a problem while loading the store. Please try again.',
  STALLED:
    'This audit did not finish in time — our audit service may be busy or restarting. Please run it again.',
  INTERNAL: 'Something went wrong on our side. Please try again; our team has been notified.',
};

/** Ordered pipeline steps shown on the live progress screen. */
export const PIPELINE_STEPS = [
  { key: 'validate_url', label: 'Checking the URL' },
  { key: 'detect_platform', label: 'Detecting the platform and theme' },
  { key: 'discover_pages', label: 'Finding the key pages' },
  { key: 'capture', label: 'Capturing pages on mobile and desktop' },
  { key: 'performance', label: 'Measuring speed with PageSpeed Insights' },
  { key: 'run_checks', label: 'Running conversion checks' },
  { key: 'llm_checks', label: 'Reviewing design and copy' },
  { key: 'score', label: 'Scoring and prioritizing' },
  { key: 'fix_guides', label: 'Writing the fix guides' },
  { key: 'persist', label: 'Finalizing the report' },
] as const;
export type PipelineStepKey = (typeof PIPELINE_STEPS)[number]['key'];

export const STEP_STATUSES = ['pending', 'running', 'done', 'skipped', 'failed'] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

/** Browser viewports per PRD §2.3. */
export const VIEWPORTS = {
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const satisfies Record<
  Device,
  {
    width: number;
    height: number;
    deviceScaleFactor: number;
    isMobile: boolean;
    hasTouch: boolean;
  }
>;

/** Crawl budget per PRD §2.3 (interpretation documented in docs/plans/phase-1.md). */
export const CRAWL_BUDGET = {
  maxPages: 6,
  maxDurationMs: 90_000,
  minRequestIntervalMs: 1_000,
  maxRedirects: 5,
  /**
   * Whole audit job limit (4 minutes; the stall cut-off is 10). The AI step gets whatever is left
   * after the crawl, minus a reserve for scoring and saving, so it can never fail the audit.
   */
  jobTimeoutMs: 240_000,
} as const;

export const AUDIT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * An audit still queued/running this long after creation is treated as stalled (worker offline
 * or crashed): it is marked failed with STALLED, never reused from the cache, and skipped by the
 * worker if the job is picked up later. Generous vs the 3-minute job budget to allow for queue
 * wait and a cold-starting worker.
 */
export const STALE_AUDIT_MS = 10 * 60 * 1000;

export const ANON_RATE_LIMIT = { max: 3, windowMs: 24 * 60 * 60 * 1000 } as const;

export const ANON_RETENTION_DAYS = 30;

/** Minimum tap target size for primary actions on mobile (CSS px). */
export const MIN_TAP_TARGET_PX = 44;
/** WCAG 2.2 AA (2.5.8 Target Size, Minimum): below this a control is genuinely hard to tap. */
export const MIN_TAP_TARGET_AA_PX = 24;

/** Core Web Vitals "good" thresholds. */
export const CWV_THRESHOLDS = {
  lcpGoodMs: 2_500,
  lcpPoorMs: 4_000,
  clsGood: 0.1,
  clsPoor: 0.25,
  inpGoodMs: 200,
  inpPoorMs: 500,
} as const;

// ---------------------------------------------------------------------------
// Phase 2 (docs/plans/phase-2.md)
// ---------------------------------------------------------------------------

/** `deep` audits crawl up to DEEP_AUDIT.maxProducts product pages (A3). */
export const AUDIT_KINDS = ['standard', 'deep'] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

export const DEEP_AUDIT = { maxProducts: 25, jobTimeoutMs: 8 * 60_000 } as const;

/** Who typically implements a fix (B3 action plan). */
export const OWNER_TYPES = ['merchant', 'developer'] as const;
export type OwnerType = (typeof OWNER_TYPES)[number];

/** Which store metric a check's uplift range applies to (B1 revenue estimator). */
export const UPLIFT_METRICS = ['conversion_rate', 'aov'] as const;
export type UpliftMetric = (typeof UPLIFT_METRICS)[number];

/** Where merchant metrics came from; `shopify` arrives with the app (Release 2.1). */
export const METRICS_SOURCES = ['manual', 'shopify'] as const;
export type MetricsSource = (typeof METRICS_SOURCES)[number];

/** Insight families produced by the worker (A1 design, A2 copy, A4 app bloat, A8 trust). */
export const INSIGHT_KINDS = ['design', 'copy', 'app_bloat', 'trust'] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];

export const INSIGHT_SEVERITIES = ['high', 'medium', 'low'] as const;
export type InsightSeverity = (typeof INSIGHT_SEVERITIES)[number];

export const DESIGN_PRINCIPLES = [
  'hierarchy',
  'cta',
  'clarity',
  'whitespace',
  'typography',
  'imagery',
  'trust',
] as const;
export type DesignPrinciple = (typeof DESIGN_PRINCIPLES)[number];

export const COPY_ELEMENTS = [
  'headline',
  'subheadline',
  'cta',
  'product_title',
  'product_description',
  'shipping_microcopy',
  'returns_microcopy',
  'announcement',
] as const;
export type CopyElement = (typeof COPY_ELEMENTS)[number];

export const TRUST_TOPICS = ['shipping', 'returns', 'contact', 'about'] as const;
export type TrustTopic = (typeof TRUST_TOPICS)[number];

/** Experiment backlog (B2); `running`/`done` are driven by the split-testing engine (3.0). */
export const EXPERIMENT_STATUSES = ['idea', 'planned', 'running', 'done', 'dropped'] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number];

export const EXPERIMENT_METRICS = [
  'conversion_rate',
  'add_to_cart_rate',
  'aov',
  'revenue_per_visitor',
] as const;
export type ExperimentMetric = (typeof EXPERIMENT_METRICS)[number];

export const EXPERIMENT_METRIC_LABELS: Record<ExperimentMetric, string> = {
  conversion_rate: 'Conversion rate',
  add_to_cart_rate: 'Add-to-cart rate',
  aov: 'Average order value',
  revenue_per_visitor: 'Revenue per visitor',
};

/** Scheduled re-audits (B5). */
export const SCHEDULE_CADENCES = ['weekly', 'monthly'] as const;
export type ScheduleCadence = (typeof SCHEDULE_CADENCES)[number];

/** Store verticals detected from the catalogue (A5); `general` when no signal is strong. */
export const STORE_VERTICALS = [
  'fashion',
  'beauty',
  'supplements',
  'electronics',
  'home',
  'food',
  'general',
] as const;
export type StoreVertical = (typeof STORE_VERTICALS)[number];

/** Default statistical parameters for experiment sizing (B2). */
export const EXPERIMENT_DEFAULTS = { alpha: 0.05, power: 0.8, minDays: 14, maxDays: 56 } as const;

/** Length limits applied to anything we store from external sources. */
export const LIMITS = {
  htmlSnapshotBytes: 1_500_000,
  elementText: 200,
  bodyTextChars: 20_000,
  maxElements: 2_000,
  evidenceTextChars: 240,
  shareTokenBytes: 24,
} as const;
