import { ALL_CHECKS } from '@storelens/checks';
import type { CheckCategory, CheckMethod, FindingView } from '@storelens/shared';
import type { JourneyStep } from './journey';
import type { PrintModel } from './print-report';
import type { IssueItem } from './report-model';
import {
  firstSentence,
  proofPlanFor,
  testIdeaFor,
  type Opportunity,
  type PriorityLevel,
} from './strategy';

/**
 * The report pack's shared reference model. The five documents (full report, roadmap, findings,
 * experiments, technical results) are rendered separately, so every cross-reference is built
 * here once from the audit's own data: findings F01…, captured pages E01…, roadmap items R01…,
 * experiments X01…. Presentation only: nothing is scored, ranked or re-worded here; the order
 * comes from the report model (findings) and the CRO strategy (roadmap).
 */

export type PhaseKey = 'days-0-14' | 'days-15-30' | 'days-31-60' | 'days-61-90';

export interface PackFinding {
  ref: string;
  item: IssueItem;
  /** Captured pages the finding was observed on. */
  evidence: string[];
  roadmap: string | null;
  experiment: string | null;
}

export interface PackEvidence {
  ref: string;
  step: JourneyStep;
  /** Findings observed on this page. */
  findings: string[];
}

export interface PackRoadmapItem {
  ref: string;
  findingRef: string;
  finding: FindingView;
  level: PriorityLevel;
  phase: PhaseKey;
  /** What to change (the finding's fix guide). */
  action: string;
  /** The metric that shows whether the change worked. */
  kpi: string;
  /** How the change is validated: its experiment, or a before-and-after comparison. */
  experiment: string | null;
}

export interface PackPhase {
  key: PhaseKey;
  days: string;
  title: string;
  intro: string;
  items: PackRoadmapItem[];
}

export interface PackExperiment {
  ref: string;
  findingRef: string;
  roadmapRef: string;
  title: string;
  hypothesis: string;
  primaryMetric: string;
  guardrails: string[];
  decisionRule: string;
  level: PriorityLevel;
}

export interface PackCheck {
  finding: FindingView;
  method: CheckMethod | null;
  ref: string | null;
}

export interface ReportPack {
  findings: PackFinding[];
  evidence: PackEvidence[];
  phases: PackPhase[];
  roadmap: PackRoadmapItem[];
  experiments: PackExperiment[];
  /** Roadmap items validated by comparing before and after (no A/B test). */
  fixes: PackRoadmapItem[];
  /** Every check result, by area, for the technical results. */
  checks: PackCheck[];
  refs: {
    finding: (findingId: string) => string | null;
    roadmap: (findingId: string) => string | null;
    experiment: (findingId: string) => string | null;
  };
}

const PHASES: Array<Omit<PackPhase, 'items'> & { levels: PriorityLevel[] }> = [
  {
    key: 'days-0-14',
    days: 'Days 0–14',
    title: 'Fix confirmed failures',
    intro: 'Confirmed failures on high-impact elements (priority P0).',
    levels: ['P0'],
  },
  {
    key: 'days-15-30',
    days: 'Days 15–30',
    title: 'High-impact improvements',
    intro: 'High-impact changes, and solid ones that take little effort (P1).',
    levels: ['P1'],
  },
  {
    key: 'days-31-60',
    days: 'Days 31–60',
    title: 'Validate and extend',
    intro: 'Moderate-impact changes, and high-impact ones to validate first (P2).',
    levels: ['P2'],
  },
  {
    key: 'days-61-90',
    days: 'Days 61–90',
    title: 'Refine, then re-audit',
    intro: 'Lower-impact refinements (P3), then a new audit to confirm the fixes are detected.',
    levels: ['P3'],
  },
];

/** KPIs for changes that are fixed and compared rather than A/B tested. */
const FIX_KPI: Partial<Record<CheckCategory, string>> = {
  speed:
    'Mobile Largest Contentful Paint and Interaction to Next Paint (PageSpeed Insights field data)',
  measurement:
    'Purchase-funnel events recorded: view_item, add_to_cart, begin_checkout and purchase',
};

/** Guardrail every experiment keeps, next to the area's own guardrail. */
const REVENUE_GUARDRAIL = 'Revenue per visitor';

export function decisionRule(metric: string): string {
  return `Decide only once the sample size calculated from the store’s own baseline is reached and the test has run for at least two full weeks. Roll out the variation if ${metric.toLowerCase()} improves with 95% statistical confidence and no guardrail is significantly worse; otherwise keep the control and record the result.`;
}

export function kpiFor(f: Pick<FindingView, 'category' | 'fixGuide'>): string {
  // A fix that goes to everyone has a measure of its own: the area's usual one is for tests.
  if (f.fixGuide.rollout === 'everyone') return firstSentence(f.fixGuide.measure);
  return (
    proofPlanFor(f)?.metric ??
    FIX_KPI[f.category] ??
    'The check passes when the store is audited again'
  );
}

const pad = (prefix: string, n: number) => `${prefix}${String(n).padStart(2, '0')}`;

const METHOD_BY_CHECK = new Map<string, CheckMethod>(ALL_CHECKS.map((c) => [c.id, c.method]));

/** The problems in the order the findings sections print them: high, low, then warnings. */
function problemsInOrder(m: PrintModel): IssueItem[] {
  const byKey = new Map(m.groups.map((g) => [g.key, g.items]));
  return [
    ...(byKey.get('high') ?? []),
    ...(byKey.get('low') ?? []),
    ...(byKey.get('warnings') ?? []),
  ];
}

export function buildReportPack(m: PrintModel): ReportPack {
  const problems = problemsInOrder(m);
  const findingRefs = new Map(problems.map((i, idx) => [i.finding.id, pad('F', idx + 1)]));

  const steps = m.data.journey.steps;
  const evidence: PackEvidence[] = steps.map((step, idx) => ({
    ref: pad('E', idx + 1),
    step,
    findings: problems
      .filter((i) => i.finding.pageType === step.key)
      .map((i) => findingRefs.get(i.finding.id) ?? '')
      .filter(Boolean),
  }));
  const evidenceFor = (f: FindingView) =>
    evidence.filter((e) => e.step.key === f.pageType).map((e) => e.ref);

  // Roadmap: every problem the strategy ranked, phase by phase, in the strategy's order.
  const opportunities = m.strategy.opportunities.filter((o) => findingRefs.has(o.finding.id));
  const ordered: Opportunity[] = PHASES.flatMap((p) =>
    opportunities.filter((o) => p.levels.includes(o.level)),
  );
  const roadmap: PackRoadmapItem[] = [];
  const experiments: PackExperiment[] = [];
  for (const o of ordered) {
    const rRef = pad('R', roadmap.length + 1);
    const fRef = findingRefs.get(o.finding.id) ?? '';
    const test = testIdeaFor(o);
    const proof = proofPlanFor(o.finding);
    let xRef: string | null = null;
    if (test && proof) {
      xRef = pad('X', experiments.length + 1);
      experiments.push({
        ref: xRef,
        findingRef: fRef,
        roadmapRef: rRef,
        title: test.title,
        hypothesis: test.hypothesis,
        primaryMetric: test.primaryMetric,
        guardrails: [proof.guardrail, REVENUE_GUARDRAIL],
        decisionRule: decisionRule(test.primaryMetric),
        level: o.level,
      });
    }
    roadmap.push({
      ref: rRef,
      findingRef: fRef,
      finding: o.finding,
      level: o.level,
      phase: PHASES.find((p) => p.levels.includes(o.level))?.key ?? 'days-61-90',
      action: o.finding.fixGuide.what || (o.finding.personalizedTitle ?? o.finding.title),
      kpi: kpiFor(o.finding),
      experiment: xRef,
    });
  }

  const roadmapByFinding = new Map(roadmap.map((r) => [r.finding.id, r.ref]));
  const experimentByFinding = new Map(
    roadmap.filter((r) => r.experiment).map((r) => [r.finding.id, r.experiment as string]),
  );

  const findings: PackFinding[] = problems.map((item) => ({
    ref: findingRefs.get(item.finding.id) ?? '',
    item,
    evidence: evidenceFor(item.finding),
    roadmap: roadmapByFinding.get(item.finding.id) ?? null,
    experiment: experimentByFinding.get(item.finding.id) ?? null,
  }));

  const checks: PackCheck[] = [...m.data.findings]
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        a.checkId.localeCompare(b.checkId),
    )
    .map((finding) => ({
      finding,
      method: METHOD_BY_CHECK.get(finding.checkId) ?? null,
      ref: findingRefs.get(finding.id) ?? null,
    }));

  return {
    findings,
    evidence,
    phases: PHASES.map(({ levels: _levels, ...p }) => ({
      ...p,
      items: roadmap.filter((r) => r.phase === p.key),
    })),
    roadmap,
    experiments,
    fixes: roadmap.filter((r) => r.experiment === null),
    checks,
    refs: {
      finding: (id) => findingRefs.get(id) ?? null,
      roadmap: (id) => roadmapByFinding.get(id) ?? null,
      experiment: (id) => experimentByFinding.get(id) ?? null,
    },
  };
}

const STATUS_ORDER: Record<FindingView['status'], number> = {
  fail: 0,
  warning: 1,
  not_detectable: 2,
  pass: 3,
};

export const METHOD_LABEL: Record<CheckMethod, string> = {
  rule: 'Automated rule',
  llm: 'AI judgement',
  hybrid: 'Rule and AI judgement',
};
