import { buildJourney, type Journey, type PageRowLike } from './journey';
import { explainSpeedChecks, readCoverage, type ReportCoverage } from './report-coverage';
import { parseJsonColumnOr } from '@storelens/db';
import { adapterFor } from '@storelens/platform';
import {
  computePageScore,
  CategoryScoresSchema,
  CHECK_CATEGORIES,
  EvidenceSchema,
  FixGuideSchema,
  UpliftRangeSchema,
  type UpliftRange,
  type UsdRates,
  conversionNote,
  estimateFindingRevenue,
  metricsInUsd,
  selectAovOpportunities,
  selectQuickWins,
  totalRevenueRange,
  type CategoryScores,
  type CheckCategory,
  type FindingView,
  type MetricsSource,
  type PlanFeatures,
  type Platform,
  type RevenueEstimate,
} from '@storelens/shared';
import { z } from 'zod';
import {
  COMPANION_DOCUMENTS,
  readStoreBrand,
  resolveStoreName,
  type CompanionDocument,
  type StoreNameSource,
} from '@storelens/shared';

export type ViewerRole = 'owner' | 'admin' | 'creator' | 'share' | 'none';

/** Free teaser size (PRD §6: "top 3 findings free"). */
export const FREE_FINDINGS = 3;

export interface ReportData {
  audit: {
    id: string;
    status: string;
    createdAt: Date;
    finishedAt: Date | null;
    overallScore: number | null;
    isLimited: boolean;
    /** Null for gated viewers: the share link opens the full report, so it must not leak. */
    shareToken: string | null;
    pdfStatus: string | null;
    pdfUrl: string | null;
    userId: string | null;
    /** Market the merchant chose (playbook code), or null when inferred. */
    targetMarket: string | null;
    /** The page the merchant pasted, or null for a homepage audit. */
    entryUrl: string | null;
    /** When the audit's browser captured the pages (the evidence date). */
    capturedAt: Date | null;
    /** Hosted PDFs of the companion documents, one per type (the full report is pdfStatus/pdfUrl). */
    documents: Record<CompanionDocument, { status: string | null; url: string | null }>;
  };
  store: {
    id: string;
    url: string;
    domain: string;
    platform: Platform;
    themeName: string | null;
  };
  /** Name and logo for report covers: an admin override, the store's own metadata, or the domain. */
  brand: ReportBrand;
  categoryScores: CategoryScores | null;
  findings: FindingView[];
  quickWins: FindingView[];
  aovOpportunities: FindingView[];
  byCategory: Array<{ category: CheckCategory; findings: FindingView[] }>;
  counts: { pass: number; fail: number; warning: number; notDetectable: number };
  viewer: ViewerRole;
  /** Teaser mode: scores + top findings free; the rest behind the email gate. */
  gated: boolean;
  /** Free-tier report: top issues and a few scores only, upgrade wall for the rest. */
  limited: boolean;
  /** Fix steps removed (non-staff viewer): show the hire-a-developer call to action. */
  fixesHidden: boolean;
  hiddenCount: number;
  /** Phase 2 (B1): the store's traffic & sales inputs, when the merchant has entered them. */
  metrics: StoreMetricsView | null;
  /** Phase 2 (B1): revenue summary; null until metrics exist. */
  revenue: RevenueSummary | null;
  /**
   * Starting values for "Estimate this experiment". Null for everyone but the report's owner and
   * admins, and for plans without revenue estimates.
   */
  experimentInputs: ExperimentInputs | null;
  /** Plan features of the audit owner (what this report may show). */
  features: PlanFeatures;
  /** The page the merchant pasted, reported first ("Your page"); null for homepage audits. */
  entryPage: EntryPageReport | null;
  /** Mystery-shopper walk-through of the captured pages, with measurement set-up. */
  journey: Journey;
  /** What the audit recorded about its page views and PageSpeed data (coverage summary). */
  coverage: ReportCoverage;
}

export interface ReportBrand {
  name: string;
  source: StoreNameSource;
  /** Storage key of the audit's stored logo copy, or null (name-only cover). */
  logoKey: string | null;
}

export type EntryPageKind = 'landing' | 'product' | 'collection';

export interface EntryPageReport {
  url: string;
  kind: EntryPageKind;
  /** Page score from this page's findings only (null when too little was verifiable). */
  score: number | null;
  /** This page's findings, highest priority first (respecting the viewer's restrictions). */
  findings: FindingView[];
  counts: { pass: number; fail: number; warning: number; notDetectable: number };
  /**
   * True when the findings are also in the store issue list (product/collection pages): the
   * section then links to them instead of repeating the cards.
   */
  sharedWithStore: boolean;
}

/** Which kind of page a pasted link is, from its path (same rules as the worker). */
export function entryPageKind(url: string): EntryPageKind {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return 'landing';
  }
  if (/^\/(?:collections\/[^/]+\/)?products\/[^/]+\/?$/.test(path)) return 'product';
  if (/^\/collections\/[^/]+\/?$/.test(path)) return 'collection';
  return 'landing';
}

export interface StoreMetricsView {
  monthlySessions: number;
  conversionRate: number;
  aov: number;
  currency: string;
  source: MetricsSource;
  updatedAt: Date;
}

export interface ExperimentInputs {
  /** The store's own numbers, when this viewer may see them. */
  metrics: Pick<StoreMetricsView, 'monthlySessions' | 'conversionRate' | 'aov' | 'currency'> | null;
  /** Daily exchange rates, to show the result in US dollars (ADR-017). */
  rates: UsdRates | null;
}

export interface RevenueSummary {
  /** "USD" (ADR-017), or the store's own currency when it could not be converted. */
  currency: string;
  /** The AOV behind the estimates, in `currency`. */
  aov: number;
  /** "≈ converted from GBP at …" when the inputs were converted to dollars; empty otherwise. */
  conversionNote: string;
  /** Actionable findings that have an estimate. */
  estimatedCount: number;
  /** Actionable findings without a sourced uplift range (shown as "no estimate"). */
  unestimatedCount: number;
  total: { lowMonthly: number; highMonthly: number };
  /** Top findings by estimated value (high end), for the "where the money is" section. */
  top: FindingView[];
}

/** The subset of the Prisma Audit (+store, +findings) rows the assembler needs. */
export interface AuditRowLike {
  id: string;
  status: string;
  createdAt: Date;
  finishedAt: Date | null;
  overallScore: number | null;
  isLimited: boolean;
  shareToken: string;
  pdfStatus: string | null;
  pdfUrl: string | null;
  userId: string | null;
  targetMarket?: string | null;
  /** The page the merchant pasted (null = homepage audit). */
  entryUrl?: string | null;
  categoryScores: unknown;
  /** Stored pipeline steps (`Audit.steps`): the source of the coverage summary. */
  steps?: unknown;
  /** Stored PageSpeed result (`Audit.psi`); only whether it is null is read. */
  psi?: unknown;
  startedAt?: Date | null;
  /** StoreBrand read at audit time (`Audit.brand`). */
  brand?: unknown;
  /** Hosted companion PDFs (`AuditDocument` rows). */
  documents?: Array<{ type: string; status: string; url: string | null }>;
  store: {
    id: string;
    url: string;
    domain: string;
    platform: Platform;
    themeName: string | null;
    /** Admin override of the store's display name. */
    brandName?: string | null;
    metrics?: StoreMetricsView | null;
  };
  findings: FindingRowLike[];
  /** Captured pages (screenshots, load time, popups) for the shopper journey. */
  pages?: PageRowLike[];
}

export interface FindingRowLike {
  id: string;
  checkId: string;
  category: CheckCategory;
  pageType: FindingView['pageType'];
  device: FindingView['device'];
  status: FindingView['status'];
  impact: number;
  effort: number;
  confidence: number;
  priorityScore: number;
  title: string;
  summary: string | null;
  whyItMatters: string;
  personalizedTitle: string | null;
  personalizedWhy: string | null;
  evidence: unknown;
  fixGuide: unknown;
  isAov: boolean;
  progress?: Array<{ state: FindingView['progress'] }>;
  /** Uplift range from the check registry and the admin override (Phase 2, B1). */
  check?: { uplift: unknown; upliftOverride: unknown } | null;
}

const EvidenceArraySchema = z.array(EvidenceSchema);
const FALLBACK_GUIDE = {
  what: '',
  why: '',
  steps: ['See the check documentation.'],
  freeOption: '',
  appOption: '',
  measure: '',
};

/**
 * Revenue estimate for one finding: admin override wins over the code range; nothing without
 * metrics or a sourced range; pass/not_detectable findings never carry a number.
 */
export function revenueForFinding(
  row: Pick<FindingRowLike, 'status' | 'check'>,
  metrics: StoreMetricsView | null | undefined,
  convertedFrom?: { currency: string; aov: number } | null,
): RevenueEstimate | null {
  if (!metrics || !row.check) return null;
  if (row.status !== 'fail' && row.status !== 'warning') return null;
  const range =
    UpliftRangeSchema.safeParse(row.check.upliftOverride).data ??
    UpliftRangeSchema.safeParse(row.check.uplift).data;
  if (!range) return null;
  return estimateFindingRevenue({ metrics, uplift: range, convertedFrom });
}

function upliftForFinding(row: FindingRowLike): UpliftRange | null {
  if (!row.check) return null;
  return (
    UpliftRangeSchema.safeParse(row.check.upliftOverride).data ??
    UpliftRangeSchema.safeParse(row.check.uplift).data ??
    null
  );
}

export function toFindingView(
  row: FindingRowLike,
  metrics?: StoreMetricsView | null,
  platform?: Platform | null,
  convertedFrom?: { currency: string; aov: number } | null,
): FindingView {
  // Fix guides are stored as rendered for Shopify; the platform adapter rewrites them for
  // WooCommerce / other platforms (Shopify and unknown pass through unchanged).
  const stored = parseJsonColumnOr(FixGuideSchema, row.fixGuide, FALLBACK_GUIDE);
  const {
    platform: _p,
    platformSpecific: _s,
    ...fixGuide
  } = adapterFor(platform).adaptFixGuide(row.checkId, stored);
  return {
    id: row.id,
    checkId: row.checkId,
    category: row.category,
    pageType: row.pageType,
    device: row.device,
    status: row.status,
    impact: row.impact,
    effort: row.effort,
    confidence: row.confidence,
    priorityScore: row.priorityScore,
    title: row.title,
    summary: row.summary,
    whyItMatters: row.whyItMatters,
    personalizedTitle: row.personalizedTitle,
    personalizedWhy: row.personalizedWhy,
    evidence: parseJsonColumnOr(EvidenceArraySchema, row.evidence, []),
    fixGuide,
    isAov: row.isAov,
    progress: row.progress?.[0]?.state ?? null,
    revenue: revenueForFinding(row, metrics, convertedFrom),
    uplift: row.status === 'fail' || row.status === 'warning' ? upliftForFinding(row) : null,
  };
}

/**
 * Totals cover every actionable finding; `top` lists only findings this viewer may see
 * (`visible`), so a restricted report never carries hidden findings in its payload.
 */
function summarizeRevenue(
  findings: FindingView[],
  metrics: StoreMetricsView | null | undefined,
  visible: FindingView[] = findings,
  note = '',
): RevenueSummary | null {
  if (!metrics) return null;
  const hasEstimate = (f: FindingView): f is FindingView & { revenue: RevenueEstimate } =>
    (f.status === 'fail' || f.status === 'warning') && f.revenue != null;
  const actionable = findings.filter((f) => f.status === 'fail' || f.status === 'warning');
  const estimated = actionable.filter(hasEstimate);
  return {
    currency: metrics.currency,
    aov: metrics.aov,
    conversionNote: note,
    estimatedCount: estimated.length,
    unestimatedCount: actionable.length - estimated.length,
    total: totalRevenueRange(estimated.map((f) => f.revenue)),
    top: visible
      .filter(hasEstimate)
      .sort((a, b) => b.revenue.highMonthly - a.revenue.highMonthly)
      .slice(0, 5),
  };
}

/** Pure assembly of the report payload, including gating for anonymous creators. */
export interface BuildReportOptions {
  /**
   * Whether this viewer owns the *store's* business data. Owning an audit is not enough: stores
   * are shared by domain, so anyone can audit any store. Resolved by `isStoreOwner` (access.ts).
   */
  storeOwner?: boolean;
  /** Plan features of the audit's owner; defaults to the free set. */
  features?: PlanFeatures;
  /**
   * Whether the report owner has a paid plan (trial or active). `false` = free tier: the report
   * shows the overall score, three lens scores and the top issues, the rest behind an upgrade wall.
   * Undefined (demo, tests) = full report.
   */
  paid?: boolean;
  /**
   * The audit's anonymous creator claimed it by confirming their email (the email gate): the
   * report shows in full, whatever the owner's plan (decision D5).
   */
  unlocked?: boolean;
  /** Show implementation steps to non-staff viewers (demo). Default: hidden. */
  showFixes?: boolean;
  /**
   * Daily exchange rates (lib/fx.ts): estimates from metrics in another currency are shown in
   * US dollars (ADR-017). Without them they keep the store's currency, with its ISO code.
   */
  rates?: UsdRates | null;
}

export const FREE_FEATURES: PlanFeatures = {
  pdfExport: false,
  demographics: false,
  markets: false,
  revenueEstimates: false,
};
export const ALL_FEATURES: PlanFeatures = {
  pdfExport: true,
  demographics: true,
  markets: true,
  revenueEstimates: true,
};

export function buildReportData(
  audit: AuditRowLike,
  viewer: Exclude<ViewerRole, 'none'>,
  options: BuildReportOptions = {},
): ReportData {
  // Store metrics (sessions, conversion rate, AOV) are business data the merchant entered:
  // only the store's owner and admins see them and the estimates derived from them. Share
  // links and the PDF render without revenue numbers until an explicit opt-in exists.
  const metricsVisible = viewer === 'admin' || (viewer === 'owner' && options.storeOwner === true);
  const metrics = metricsVisible ? (audit.store.metrics ?? null) : null;
  // Estimates are shown in US dollars (ADR-017); `metrics` stays as the merchant entered it,
  // for the form, so editing never rewrites their figures in another currency.
  const usd = metrics ? metricsInUsd(metrics, options.rates) : null;
  const convertedFrom = usd?.convertedFrom ?? null;
  // Implementation steps are reserved for StoreLens staff: customers see what is wrong, why it
  // matters, where, the evidence and the impact, and can hire our CRO developer for the fix.
  // The steps are removed from the data itself, not just hidden in the UI.
  const fixesHidden = viewer !== 'admin' && options.showFixes !== true;
  const categoryScores = parseJsonColumnOr(CategoryScoresSchema, audit.categoryScores, null);
  const coverage = readCoverage({
    steps: audit.steps,
    psi: audit.psi,
    speedScored: categoryScores?.speed?.score != null,
  });
  const allFindings = explainSpeedChecks(
    audit.findings.map((row) =>
      toFindingView(row, usd?.metrics ?? null, audit.store.platform, convertedFrom),
    ),
    coverage.speed,
  )
    .map((f) =>
      fixesHidden
        ? { ...f, fixGuide: { ...f.fixGuide, steps: [], freeOption: '', appOption: '' } }
        : f,
    )
    .sort((a, b) => b.priorityScore - a.priorityScore || b.impact - a.impact);
  // The pasted landing page has its own section; its findings are not store issues.
  const entryUrl = audit.entryUrl ?? null;
  const entryKind = entryUrl ? entryPageKind(entryUrl) : null;
  const pageFindings = entryKind ? allFindings.filter((f) => f.pageType === entryKind) : [];
  const findings = allFindings.filter((f) => f.pageType !== 'landing');
  const gated = viewer === 'creator';
  // Free-tier report (signed-in owner without a plan, or a share link of one), unless the
  // creator unlocked this audit by confirming their email.
  const limited =
    !gated && viewer !== 'admin' && options.paid === false && options.unlocked !== true;
  const restricted = gated || limited;
  const actionable = findings.filter((f) => f.status === 'fail' || f.status === 'warning');
  const counts = {
    pass: findings.filter((f) => f.status === 'pass').length,
    fail: findings.filter((f) => f.status === 'fail').length,
    warning: findings.filter((f) => f.status === 'warning').length,
    notDetectable: findings.filter((f) => f.status === 'not_detectable').length,
  };
  const visible = restricted ? actionable.slice(0, FREE_FINDINGS) : findings;
  const features = viewer === 'admin' ? ALL_FEATURES : (options.features ?? FREE_FEATURES);
  const byCategory = CHECK_CATEGORIES.map((category) => ({
    category,
    findings: visible.filter((f) => f.category === category),
  })).filter((g) => g.findings.length > 0);

  return {
    audit: {
      id: audit.id,
      status: audit.status,
      createdAt: audit.createdAt,
      finishedAt: audit.finishedAt,
      overallScore: audit.overallScore,
      isLimited: audit.isLimited,
      // Gated (anonymous, email not given) viewers must not receive links to the full report.
      shareToken: gated ? null : audit.shareToken,
      pdfStatus: audit.pdfStatus,
      pdfUrl: gated ? null : audit.pdfUrl,
      userId: audit.userId,
      targetMarket: audit.targetMarket ?? null,
      entryUrl,
      capturedAt: audit.startedAt ?? null,
      documents: companionDocuments(audit.documents ?? [], gated),
    },
    store: {
      id: audit.store.id,
      url: audit.store.url,
      domain: audit.store.domain,
      platform: audit.store.platform,
      themeName: audit.store.themeName,
    },
    brand: reportBrand(audit),
    categoryScores,
    findings: visible,
    quickWins: restricted ? [] : selectQuickWins(findings, 5),
    aovOpportunities: restricted ? [] : selectAovOpportunities(findings, 5),
    byCategory,
    counts,
    viewer,
    gated,
    limited,
    fixesHidden,
    hiddenCount: restricted ? Math.max(0, actionable.length - FREE_FINDINGS) : 0,
    metrics,
    revenue: summarizeRevenue(
      findings,
      usd?.metrics ?? null,
      visible,
      convertedFrom ? conversionNote(convertedFrom.currency, options.rates) : '',
    ),
    journey: buildJourney({
      pages: audit.pages ?? [],
      allFindings: findings,
      visibleFindings: visible,
    }),
    experimentInputs:
      (viewer === 'owner' || viewer === 'admin') && !restricted && features.revenueEstimates
        ? {
            metrics: metrics && {
              monthlySessions: metrics.monthlySessions,
              conversionRate: metrics.conversionRate,
              aov: metrics.aov,
              currency: metrics.currency,
            },
            rates: options.rates ?? null,
          }
        : null,
    coverage,
    features,
    entryPage:
      entryUrl && entryKind
        ? {
            url: entryUrl,
            kind: entryKind,
            score: computePageScore(pageFindings),
            // Restricted viewers see the page's actionable issues (up to the free allowance).
            findings: restricted
              ? pageFindings
                  .filter((f) => f.status === 'fail' || f.status === 'warning')
                  .slice(0, FREE_FINDINGS)
              : pageFindings,
            counts: {
              pass: pageFindings.filter((f) => f.status === 'pass').length,
              fail: pageFindings.filter((f) => f.status === 'fail').length,
              warning: pageFindings.filter((f) => f.status === 'warning').length,
              notDetectable: pageFindings.filter((f) => f.status === 'not_detectable').length,
            },
            sharedWithStore: entryKind !== 'landing',
          }
        : null,
  };
}

/** Pure: the cover's store name and logo for an audit row. */
export function reportBrand(audit: Pick<AuditRowLike, 'brand' | 'store'>): ReportBrand {
  const brand = readStoreBrand(audit.brand);
  const name = resolveStoreName({
    override: audit.store.brandName,
    brand,
    domain: audit.store.domain,
  });
  return { ...name, logoKey: brand?.logo?.key ?? null };
}

/** Pure: each companion document's hosted PDF; gated viewers get no links (as for the full report). */
function companionDocuments(
  rows: Array<{ type: string; status: string; url: string | null }>,
  gated: boolean,
): ReportData['audit']['documents'] {
  const out = {} as ReportData['audit']['documents'];
  for (const type of COMPANION_DOCUMENTS) {
    const row = rows.find((r) => r.type === type);
    out[type] = {
      status: row?.status ?? null,
      url: !gated && row?.status === 'ready' ? row.url : null,
    };
  }
  return out;
}
