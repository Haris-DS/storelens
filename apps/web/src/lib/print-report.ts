/**
 * Presentation model of the printed / PDF report ("CRO & Sales Growth Intelligence Audit").
 *
 * Every number here comes from the audit as stored: the report data, the category scores the
 * worker computed and the strategy built from the findings. These helpers group, count and
 * label that data for the page; they never re-score, re-rank or re-word a finding. Checks that
 * could not be verified stay "not verified": they are never drawn or counted as failures.
 */
import { buildLenses, scoreVerdict, type CategoryScoreMap, type Lens } from '@storelens/analytics';
import { playbookFor } from '@storelens/analytics/markets';
import {
  CATEGORY_WEIGHTS,
  CHECK_CATEGORIES,
  CHECK_CATEGORY_LABELS,
  findingBasis,
  formatPercent,
  REPORT_DOCUMENT_TITLES,
  type CategoryScores,
  type CheckCategory,
  type Evidence,
  type FindingStatus,
  type FindingView,
  type PageType,
} from '@storelens/shared';
import type { CaptureInsights } from './audience';
import type { ReportData } from './report-data';
import {
  buildIssueItems,
  sortIssues,
  summarize,
  type IssueItem,
  type ReportSummary,
  type Severity,
} from './report-model';
import { buildCroStrategy, type CroStrategy, type Opportunity } from './strategy';

export const REPORT_TITLE = REPORT_DOCUMENT_TITLES.audit;

/** Outcome words used throughout the printed report (one vocabulary for text, charts and keys). */
export const OUTCOME_LABEL: Record<FindingStatus, string> = {
  pass: 'Met',
  warning: 'Partly met',
  fail: 'Not met',
  not_detectable: 'Not verified',
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];

const PAGE_LABEL: Record<PageType, string> = {
  home: 'Home page',
  collection: 'Collection page',
  product: 'Product page',
  cart: 'Cart page',
  cart_drawer: 'Cart drawer',
  landing: 'Entry page',
};

export function pageLabel(pageType: PageType): string {
  return PAGE_LABEL[pageType] ?? pageType;
}

export function categoryName(category: CheckCategory): string {
  const label = CHECK_CATEGORY_LABELS[category] ?? category;
  // Sentence case for print ("Product page", "Cart & checkout"), keeping acronyms (AOV, UX).
  return label
    .split(' ')
    .map((w, i) => (i === 0 || /^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}

export type EvidenceBasis = 'observed' | 'likely' | 'unavailable';

/** How a finding is known: seen on the page, inferred from indirect signals, or not checkable. */
export function evidenceBasis(f: Pick<FindingView, 'status' | 'confidence'>): EvidenceBasis {
  if (f.status === 'not_detectable') return 'unavailable';
  return findingBasis(f.confidence) === 'observed' ? 'observed' : 'likely';
}

export const BASIS_LABEL: Record<EvidenceBasis, string> = {
  observed: 'Observed',
  likely: 'Likely, please verify',
  unavailable: 'Not available',
};

export const BASIS_EXPLANATION: Record<EvidenceBasis, string> = {
  observed: 'Seen directly on the store’s public pages when they were captured.',
  likely: 'Inferred from indirect signals, such as a missing app script. Verify on the store.',
  unavailable: 'The check could not be run on the captured pages, so it has no outcome.',
};

// ---------------------------------------------------------------------------------------------
// Findings

export type FindingGroupKey = 'working' | 'high' | 'low' | 'warnings';

export interface FindingGroup {
  key: FindingGroupKey;
  title: string;
  intro: string;
  items: IssueItem[];
}

const GROUP_COPY: Record<FindingGroupKey, { title: string; intro: string }> = {
  working: {
    title: 'What is working',
    intro:
      'Checks the store passed. They are worth protecting when the theme, apps or page layouts change.',
  },
  high: {
    title: 'High priority',
    intro:
      'Requirements the store does not meet, rated critical or high from the business impact of the check and how directly the problem was observed.',
  },
  low: {
    title: 'Low priority',
    intro:
      'Requirements the store does not meet with a medium or low rating: a smaller expected effect, or a problem that could only be inferred.',
  },
  warnings: {
    title: 'Warnings',
    intro:
      'Requirements the store meets only in part. Each keeps the priority rating it was given, so a critical warning still deserves early attention.',
  },
};

const isHigh = (i: IssueItem) => i.severity === 'critical' || i.severity === 'high';

/**
 * The four finding groups in reading order: what works, then problems by priority, then partial
 * results. Not-verified checks belong to none of them (they are listed with the evidence).
 */
export function groupFindings(items: IssueItem[]): FindingGroup[] {
  const sorted = sortIssues(items);
  const working = items
    .filter((i) => i.finding.status === 'pass')
    .sort(
      (a, b) =>
        b.finding.impact - a.finding.impact || a.finding.title.localeCompare(b.finding.title),
    );
  const fails = sorted.filter((i) => i.finding.status === 'fail');
  const groups: Record<FindingGroupKey, IssueItem[]> = {
    working,
    high: fails.filter(isHigh),
    low: fails.filter((i) => !isHigh(i)),
    warnings: sorted.filter((i) => i.finding.status === 'warning'),
  };
  return (['working', 'high', 'low', 'warnings'] as const).map((key) => ({
    key,
    ...GROUP_COPY[key],
    items: groups[key],
  }));
}

export interface EvidenceLine {
  /** Plain-language description of what was (or was not) found. */
  note: string;
  /** Quoted page text, when the check captured some. */
  quote: string | null;
  /** "Page weight: 16 MB (target < 5 MB)", when the evidence is a measurement. */
  measurement: string | null;
  page: string;
  device: string | null;
  url: string;
  screenshotUrl: string | null;
}

function formatNumber(n: number): string {
  return Number.isInteger(n)
    ? n.toLocaleString('en-US')
    : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function measurementText(metric: NonNullable<Evidence['metric']>): string {
  const unit = metric.unit ?? '';
  const target =
    metric.threshold !== undefined
      ? ` (target ${metric.comparator ?? '<'} ${formatNumber(metric.threshold)}${unit})`
      : '';
  return `${metric.name}: ${formatNumber(metric.value)}${unit}${target}`;
}

export function evidenceLines(f: Pick<FindingView, 'evidence'>): EvidenceLine[] {
  return f.evidence.map((e) => ({
    note: e.note,
    quote: e.text && !e.metric && e.text !== e.note ? e.text : null,
    measurement: e.metric ? measurementText(e.metric) : null,
    page: pageLabel(e.pageType),
    device: e.device ? (e.device === 'mobile' ? 'Mobile' : 'Desktop') : null,
    url: e.pageUrl,
    screenshotUrl: e.screenshotUrl ?? null,
  }));
}

/**
 * The published benchmark for a change, worded as a reference point. Null when the check has no
 * sourced range: the report then says so instead of showing a number.
 */
export function benchmarkText(
  f: Pick<FindingView, 'uplift'>,
): { text: string; source: string; url: string } | null {
  const u = f.uplift;
  if (!u) return null;
  const metric = u.metric === 'aov' ? 'average order value' : 'conversion rate';
  return {
    text: `Published benchmark: +${formatPercent(u.low)} to +${formatPercent(u.high)} relative change in ${metric} where other stores made this change. A reference point, not a forecast for this store.`,
    source: u.source.note,
    url: u.source.url,
  };
}

/** The reason a check could not be verified, from its own evidence note or summary. */
export function notVerifiedReason(f: FindingView): string {
  return (
    f.evidence.find((e) => e.note)?.note ??
    f.summary ??
    'The captured pages did not contain what this check reads.'
  );
}

// ---------------------------------------------------------------------------------------------
// Scores and coverage

export interface CategoryRow {
  key: CheckCategory;
  label: string;
  /** Share of the overall-score weighting (0 for categories reported outside the score). */
  weightShare: number;
  /** False for categories that never count toward the overall score (weight 0). */
  weighted: boolean;
  score: number | null;
  passed: number;
  warning: number;
  failed: number;
  notVerified: number;
  total: number;
  /** Verified checks ÷ all checks in the category; null when the category had no checks. */
  verifiedShare: number | null;
}

const TOTAL_WEIGHT = CHECK_CATEGORIES.reduce((sum, c) => sum + CATEGORY_WEIGHTS[c], 0);

function countsFromFindings(findings: FindingView[], category: CheckCategory) {
  const own = findings.filter((f) => f.category === category);
  return {
    score: null,
    passed: own.filter((f) => f.status === 'pass').length,
    warning: own.filter((f) => f.status === 'warning').length,
    failed: own.filter((f) => f.status === 'fail').length,
    notDetectable: own.filter((f) => f.status === 'not_detectable').length,
    total: own.length,
  };
}

/** One row per check category, from the stored category scores (findings only as a fallback). */
export function categoryRows(
  scores: CategoryScores | null,
  findings: FindingView[],
): CategoryRow[] {
  return CHECK_CATEGORIES.map((key) => {
    const s = scores?.[key] ?? countsFromFindings(findings, key);
    const weight = CATEGORY_WEIGHTS[key];
    return {
      key,
      label: categoryName(key),
      weightShare: TOTAL_WEIGHT > 0 ? weight / TOTAL_WEIGHT : 0,
      weighted: weight > 0,
      score: s.score,
      passed: s.passed,
      warning: s.warning,
      failed: s.failed,
      notVerified: s.notDetectable,
      total: s.total,
      verifiedShare: s.total > 0 ? (s.total - s.notDetectable) / s.total : null,
    };
  });
}

/**
 * How much of the overall-score weighting the published overall score actually rests on. The
 * score itself is the stored one; this only discloses which weighted categories had no score.
 */
export function overallCoverage(rows: CategoryRow[]): {
  weightCovered: number;
  excluded: string[];
} {
  const weighted = rows.filter((r) => r.weighted);
  const covered = weighted.filter((r) => r.score !== null);
  return {
    weightCovered: covered.reduce((sum, r) => sum + r.weightShare, 0),
    excluded: weighted.filter((r) => r.score === null).map((r) => r.label),
  };
}

export interface Distribution {
  met: number;
  partly: number;
  notMet: number;
  notVerified: number;
  total: number;
  verified: number;
}

export function distribution(counts: ReportData['counts']): Distribution {
  const total = counts.pass + counts.warning + counts.fail + counts.notDetectable;
  return {
    met: counts.pass,
    partly: counts.warning,
    notMet: counts.fail,
    notVerified: counts.notDetectable,
    total,
    verified: total - counts.notDetectable,
  };
}

/** Problems per priority rating, split by outcome (not met / partly met). */
export function severityMatrix(
  items: IssueItem[],
): Array<{ severity: Severity; notMet: number; partly: number }> {
  return SEVERITIES.map((severity) => {
    const own = items.filter((i) => i.severity === severity);
    return {
      severity,
      notMet: own.filter((i) => i.finding.status === 'fail').length,
      partly: own.filter((i) => i.finding.status === 'warning').length,
    };
  });
}

export type LedgerCell = 'fail' | 'warning' | 'pass' | 'not_detectable';

/** One cell per check, per category: the audit at a glance, unverified checks included. */
export function ledgerRows(
  rows: CategoryRow[],
): Array<{ key: CheckCategory; label: string; cells: LedgerCell[] }> {
  return rows
    .filter((r) => r.total > 0)
    .map((r) => ({
      key: r.key,
      label: r.label,
      cells: [
        ...Array<LedgerCell>(r.failed).fill('fail'),
        ...Array<LedgerCell>(r.warning).fill('warning'),
        ...Array<LedgerCell>(r.passed).fill('pass'),
        ...Array<LedgerCell>(r.notVerified).fill('not_detectable'),
      ],
    }));
}

export interface AreaPriority {
  key: CheckCategory;
  label: string;
  critical: number;
  high: number;
  other: number;
  score: number | null;
}

/** Areas ranked by how many critical and high-priority problems they hold. */
export function areaPriorities(items: IssueItem[], rows: CategoryRow[], limit = 4): AreaPriority[] {
  return rows
    .map((r) => {
      const own = items.filter((i) => i.severity !== null && i.finding.category === r.key);
      return {
        key: r.key,
        label: r.label,
        critical: own.filter((i) => i.severity === 'critical').length,
        high: own.filter((i) => i.severity === 'high').length,
        other: own.filter((i) => i.severity === 'medium' || i.severity === 'low').length,
        score: r.score,
        weight: CATEGORY_WEIGHTS[r.key],
      };
    })
    .filter((a) => a.critical + a.high > 0)
    .sort((a, b) => b.critical - a.critical || b.high - a.high || b.weight - a.weight)
    .slice(0, limit)
    .map(({ weight: _w, ...rest }) => rest);
}

// ---------------------------------------------------------------------------------------------
// Roadmap

export interface Horizon {
  key: 'immediate' | 'short' | 'longer';
  title: string;
  intro: string;
  items: Opportunity[];
}

/**
 * The strategy's priority levels as three horizons. No dates or hours: the audit cannot know a
 * team's capacity, so the order is the plan.
 */
export function roadmapHorizons(strategy: CroStrategy): Horizon[] {
  return [
    {
      key: 'immediate',
      title: 'Immediate actions',
      intro: 'Confirmed failures on high-impact elements (priority P0).',
      items: strategy.byLevel.P0,
    },
    {
      key: 'short',
      title: 'Short-term improvements',
      intro: 'High-impact changes, and solid ones that take little effort (P1).',
      items: strategy.byLevel.P1,
    },
    {
      key: 'longer',
      title: 'Longer-term opportunities',
      intro: 'Moderate-impact changes, and high-impact ones to validate first (P2 and P3).',
      items: [...strategy.byLevel.P2, ...strategy.byLevel.P3],
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Whole report

export interface PrintModel {
  data: ReportData;
  insights: CaptureInsights | null;
  /** Restricted (free or gated) report: top findings only, analysis sections left out. */
  restricted: boolean;
  date: string;
  /** When the pages were captured (the evidence date), or null when not recorded. */
  capturedDate: string | null;
  /** `name` is the cover name (override, the store's own metadata, or the domain). */
  store: { name: string; domain: string; url: string; platform: string; theme: string | null };
  market: { name: string; how: 'selected' | 'inferred' } | null;
  score: { overall: number | null; band: string };
  strategy: CroStrategy;
  items: IssueItem[];
  summary: ReportSummary;
  /**
   * Problems (not met or partly met) in the whole audit. A restricted report carries only the
   * top few (`shown`); `hidden` counts the rest, so totals never shrink to what is shown.
   */
  problems: { total: number; shown: number; hidden: number };
  groups: FindingGroup[];
  notVerified: FindingView[];
  topProblems: IssueItem[];
  rows: CategoryRow[];
  coverage: { weightCovered: number; excluded: string[] };
  distribution: Distribution;
  matrix: Array<{ severity: Severity; notMet: number; partly: number }>;
  ledger: Array<{ key: CheckCategory; label: string; cells: LedgerCell[] }>;
  areas: AreaPriority[];
  lenses: Lens[];
  horizons: Horizon[];
}

export function formatReportDate(d: Date): string {
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

const PLATFORM_LABEL: Record<string, string> = {
  shopify: 'Shopify',
  woocommerce: 'WooCommerce',
  bigcommerce: 'BigCommerce',
};

export function buildPrintModel(data: ReportData, insights: CaptureInsights | null): PrintModel {
  const restricted = data.gated || data.limited;
  const items = buildIssueItems(data.findings);
  const sorted = sortIssues(items);
  const strategy = buildCroStrategy({
    findings: data.findings,
    overallScore: data.audit.overallScore,
    counts: data.counts,
    isLimited: data.audit.isLimited,
    gated: data.gated,
  });
  const rows = categoryRows(data.categoryScores, data.findings);
  const chosen = playbookFor(data.audit.targetMarket);
  const inferred = insights?.markets?.market ?? null;
  const lenses = buildLenses(
    data.categoryScores as unknown as CategoryScoreMap | null,
    insights?.signals ?? null,
  ).map((l) =>
    restricted && (l.key === 'analytics' || l.key === 'seo') ? { ...l, locked: true } : l,
  );

  const summary = summarize(items);
  return {
    data,
    insights,
    restricted,
    date: formatReportDate(data.audit.finishedAt ?? data.audit.createdAt),
    capturedDate: data.audit.capturedAt ? formatReportDate(data.audit.capturedAt) : null,
    store: {
      name: data.brand.name,
      domain: data.store.domain,
      url: data.audit.entryUrl ?? data.store.url,
      platform: PLATFORM_LABEL[data.store.platform] ?? data.store.platform,
      theme: data.store.themeName,
    },
    market: chosen
      ? { name: chosen.name, how: 'selected' }
      : inferred
        ? { name: inferred.name, how: 'inferred' }
        : null,
    score: { overall: data.audit.overallScore, band: scoreVerdict(data.audit.overallScore).label },
    strategy,
    items,
    summary,
    problems: {
      total: summary.totalIssues + data.hiddenCount,
      shown: summary.totalIssues,
      hidden: data.hiddenCount,
    },
    groups: groupFindings(items),
    notVerified: data.findings.filter((f) => f.status === 'not_detectable'),
    topProblems: sorted.filter((i) => i.severity !== null).slice(0, 5),
    rows,
    coverage: overallCoverage(rows),
    distribution: distribution(data.counts),
    matrix: severityMatrix(items),
    ledger: ledgerRows(rows),
    areas: areaPriorities(items, rows),
    lenses,
    horizons: roadmapHorizons(strategy),
  };
}

/** Escapes a value for a CSS string literal (used in the page header margin box). */
export function cssString(value: string): string {
  return `"${value
    .replace(/[\\"]/g, (c) => `\\${c}`)
    .replace(/[\n\r\f]/g, ' ')
    .replace(/</g, '\\3c ')}"`;
}
