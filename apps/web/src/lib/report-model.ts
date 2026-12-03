import type { CheckCategory, FindingView } from '@storelens/shared';
import type { LensKey } from '@storelens/analytics';
import { levelFor, type PriorityLevel } from './strategy';

/**
 * Dashboard view model for a report: maps each finding to a severity (P0–P3 → Critical…Low)
 * and an audit lens, and derives the summary counters. Pure; shared by real reports and the
 * live demo so both render identically.
 */

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export const SEVERITY_OF: Record<PriorityLevel, Severity> = {
  P0: 'critical',
  P1: 'high',
  P2: 'medium',
  P3: 'low',
};

export const SEVERITY_META: Record<Severity, { label: string; level: PriorityLevel }> = {
  critical: { label: 'Critical', level: 'P0' },
  high: { label: 'High', level: 'P1' },
  medium: { label: 'Medium', level: 'P2' },
  low: { label: 'Low', level: 'P3' },
};

export const LENS_OF_CATEGORY: Record<CheckCategory, LensKey> = {
  product_page: 'cro',
  cart_checkout: 'cro',
  trust: 'cro',
  aov_levers: 'cro',
  navigation_discovery: 'ux',
  mobile_ux: 'ux',
  speed: 'performance',
  measurement: 'performance',
};

export interface IssueItem {
  finding: FindingView;
  /** null for passed / not-detectable checks. */
  severity: Severity | null;
  lens: LensKey;
  quickWin: boolean;
  /** Developer-level health item (speed, errors, accessibility): listed in the technical appendix. */
  technical: boolean;
}

/** Checks that are site health rather than a direct sales lever. */
const TECHNICAL_CHECKS = new Set(['global.broken_console', 'global.accessibility']);

export function isTechnical(f: Pick<FindingView, 'category' | 'checkId'>): boolean {
  return f.category === 'speed' || TECHNICAL_CHECKS.has(f.checkId);
}

export interface ReportSummary {
  totalIssues: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  quickWins: number;
  conversionOpportunities: number;
  passed: number;
  notDetectable: number;
}

const actionable = (f: FindingView) => f.status === 'fail' || f.status === 'warning';

export function buildIssueItems(findings: FindingView[]): IssueItem[] {
  return findings.map((f) => ({
    finding: f,
    severity: actionable(f) ? SEVERITY_OF[levelFor(f)] : null,
    lens: LENS_OF_CATEGORY[f.category],
    quickWin: actionable(f) && f.effort <= 2 && f.impact >= 3,
    technical: isTechnical(f),
  }));
}

export function summarize(items: IssueItem[]): ReportSummary {
  const issues = items.filter((i) => i.severity !== null);
  const count = (s: Severity) => issues.filter((i) => i.severity === s).length;
  return {
    totalIssues: issues.length,
    critical: count('critical'),
    high: count('high'),
    medium: count('medium'),
    low: count('low'),
    quickWins: issues.filter((i) => i.quickWin).length,
    // Revenue-path issues (product page, cart, trust, AOV) at Critical/High severity.
    conversionOpportunities: issues.filter(
      (i) => i.lens === 'cro' && (i.severity === 'critical' || i.severity === 'high'),
    ).length,
    passed: items.filter((i) => i.finding.status === 'pass').length,
    notDetectable: items.filter((i) => i.finding.status === 'not_detectable').length,
  };
}

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/** Issues first by severity, then by the finding's priority score. */
export function sortIssues(items: IssueItem[]): IssueItem[] {
  return [...items].sort((a, b) => {
    const sa = a.severity == null ? 9 : SEVERITY_ORDER[a.severity];
    const sb = b.severity == null ? 9 : SEVERITY_ORDER[b.severity];
    return sa - sb || b.finding.priorityScore - a.finding.priorityScore;
  });
}

/** Card anchor id of a finding (used by the explorer, summaries and roadmap links). */
export function issueAnchor(checkId: string): string {
  return `f-${checkId.replace('.', '-')}`;
}
