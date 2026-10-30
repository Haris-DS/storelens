import { parseJsonColumnOr } from '@storelens/db';
import {
  CategoryScoresSchema,
  CHECK_CATEGORIES,
  EvidenceSchema,
  FixGuideSchema,
  selectAovOpportunities,
  selectQuickWins,
  type CategoryScores,
  type CheckCategory,
  type FindingView,
  type Platform,
} from '@storelens/shared';
import { z } from 'zod';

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
    shareToken: string;
    pdfStatus: string | null;
    pdfUrl: string | null;
    userId: string | null;
  };
  store: { url: string; domain: string; platform: Platform; themeName: string | null };
  categoryScores: CategoryScores | null;
  findings: FindingView[];
  quickWins: FindingView[];
  aovOpportunities: FindingView[];
  byCategory: Array<{ category: CheckCategory; findings: FindingView[] }>;
  counts: { pass: number; fail: number; warning: number; notDetectable: number };
  viewer: ViewerRole;
  /** Teaser mode: scores + top findings free; the rest behind the email gate. */
  gated: boolean;
  hiddenCount: number;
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
  categoryScores: unknown;
  store: { url: string; domain: string; platform: Platform; themeName: string | null };
  findings: FindingRowLike[];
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

export function toFindingView(row: FindingRowLike): FindingView {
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
    fixGuide: parseJsonColumnOr(FixGuideSchema, row.fixGuide, FALLBACK_GUIDE),
    isAov: row.isAov,
    progress: row.progress?.[0]?.state ?? null,
  };
}

/** Pure assembly of the report payload, including gating for anonymous creators. */
export function buildReportData(
  audit: AuditRowLike,
  viewer: Exclude<ViewerRole, 'none'>,
): ReportData {
  const findings = audit.findings
    .map(toFindingView)
    .sort((a, b) => b.priorityScore - a.priorityScore || b.impact - a.impact);
  const gated = viewer === 'creator';
  const actionable = findings.filter((f) => f.status === 'fail' || f.status === 'warning');
  const counts = {
    pass: findings.filter((f) => f.status === 'pass').length,
    fail: findings.filter((f) => f.status === 'fail').length,
    warning: findings.filter((f) => f.status === 'warning').length,
    notDetectable: findings.filter((f) => f.status === 'not_detectable').length,
  };
  const visible = gated ? actionable.slice(0, FREE_FINDINGS) : findings;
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
      shareToken: audit.shareToken,
      pdfStatus: audit.pdfStatus,
      pdfUrl: audit.pdfUrl,
      userId: audit.userId,
    },
    store: audit.store,
    categoryScores: parseJsonColumnOr(CategoryScoresSchema, audit.categoryScores, null),
    findings: visible,
    quickWins: gated ? [] : selectQuickWins(findings, 5),
    aovOpportunities: gated ? [] : selectAovOpportunities(findings, 5),
    byCategory,
    counts,
    viewer,
    gated,
    hiddenCount: gated ? Math.max(0, actionable.length - FREE_FINDINGS) : 0,
  };
}
