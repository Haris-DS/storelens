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

export const PAGE_TYPES = ['home', 'collection', 'product', 'cart', 'cart_drawer'] as const;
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

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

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
  /** Whole audit job must finish under 3 minutes. */
  jobTimeoutMs: 170_000,
} as const;

export const AUDIT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const ANON_RATE_LIMIT = { max: 3, windowMs: 24 * 60 * 60 * 1000 } as const;

export const ANON_RETENTION_DAYS = 30;

/** Minimum tap target size for primary actions on mobile (CSS px). */
export const MIN_TAP_TARGET_PX = 44;

/** Core Web Vitals "good" thresholds. */
export const CWV_THRESHOLDS = {
  lcpGoodMs: 2_500,
  lcpPoorMs: 4_000,
  clsGood: 0.1,
  clsPoor: 0.25,
  inpGoodMs: 200,
  inpPoorMs: 500,
} as const;

/** Length limits applied to anything we store from external sources. */
export const LIMITS = {
  htmlSnapshotBytes: 1_500_000,
  elementText: 200,
  bodyTextChars: 20_000,
  maxElements: 2_000,
  evidenceTextChars: 240,
  shareTokenBytes: 24,
} as const;
