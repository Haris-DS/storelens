import { CHECK_CATEGORY_LABELS, type CheckCategory, type FindingView } from '@storelens/shared';

/**
 * CRO strategy layer for the report (CCRO sections: executive summary, prioritized
 * opportunities, 14-day roadmap, A/B test ideas, measurement). Pure and deterministic: every
 * statement is derived from the audit's findings, and every score shows its inputs.
 */

export type PriorityLevel = 'P0' | 'P1' | 'P2' | 'P3';

export interface IceScore {
  /** 1–10, from the check's business impact (1–5). */
  impact: number;
  /** 1–10, from how confidently the issue was detected (0–1). */
  confidence: number;
  /** 1–10, from the implementation effort (1–5, inverted). */
  ease: number;
  /** Average of the three (1–10). */
  score: number;
}

export interface Opportunity {
  finding: FindingView;
  level: PriorityLevel;
  ice: IceScore;
  /** Plain-language reason for the level, quoting the inputs. */
  reasoning: string;
}

export interface TestIdea {
  findingId: string;
  checkId: string;
  category: CheckCategory;
  title: string;
  hypothesis: string;
  primaryMetric: string;
  guardrail: string;
  level: PriorityLevel;
}

export interface RoadmapStep {
  days: string;
  focus: string;
  items: Opportunity[];
}

export interface CroStrategy {
  headline: string;
  verdict: 'strong' | 'fixable' | 'at_risk' | 'unknown';
  strengths: FindingView[];
  topIssues: Opportunity[];
  coverage: { checked: number; verifiable: number; notDetectable: number; ratio: number };
  limitations: string[];
  opportunities: Opportunity[];
  byLevel: Record<PriorityLevel, Opportunity[]>;
  roadmap: RoadmapStep[];
  tests: TestIdea[];
  measurement: string[];
}

const EFFORT_LABEL = [
  '',
  'a setting change',
  'a small theme edit',
  'a few hours of work',
  'a project of a day or more',
  'a larger project',
];

export function iceFor(f: Pick<FindingView, 'impact' | 'confidence' | 'effort'>): IceScore {
  const impact = Math.max(1, Math.min(10, f.impact * 2));
  const confidence = Math.max(1, Math.min(10, Math.round(f.confidence * 10)));
  const ease = Math.max(1, Math.min(10, (6 - f.effort) * 2));
  return {
    impact,
    confidence,
    ease,
    score: Math.round(((impact + confidence + ease) / 3) * 10) / 10,
  };
}

/**
 * P0 critical barrier: a confirmed failure with high impact.
 * P1 high impact: big upside, or a solid one that is cheap to fix.
 * P2 medium: moderate impact, or high impact detected with low confidence (validate first).
 * P3 long-term: the rest.
 */
export function levelFor(f: FindingView): PriorityLevel {
  if (f.status === 'fail' && f.impact >= 4 && f.confidence >= 0.7) return 'P0';
  if (f.impact >= 4 && f.confidence >= 0.7) return 'P1';
  if (f.impact === 3 && f.effort <= 2 && f.confidence >= 0.7) return 'P1';
  if (f.impact >= 3) return 'P2';
  return 'P3';
}

function reasoningFor(f: FindingView, level: PriorityLevel): string {
  const conf = Math.round(f.confidence * 100);
  const why: Record<PriorityLevel, string> = {
    P0: 'confirmed failure on a high-impact element',
    P1: f.impact >= 4 ? 'high impact' : 'solid impact for little effort',
    P2:
      f.impact >= 4
        ? 'high impact but lower detection confidence — validate before investing'
        : 'moderate impact',
    P3: 'lower impact; schedule after the bigger wins',
  };
  return `${why[level]}: impact ${f.impact}/5, ${conf}% detection confidence, ${EFFORT_LABEL[f.effort] ?? `effort ${f.effort}/5`}.`;
}

const METRIC_BY_CATEGORY: Record<CheckCategory, { metric: string; guardrail: string } | null> = {
  product_page: { metric: 'Product-page add-to-cart rate', guardrail: 'Conversion rate' },
  cart_checkout: {
    metric: 'Checkout initiation rate (cart → checkout)',
    guardrail: 'Conversion rate',
  },
  aov_levers: { metric: 'Average order value', guardrail: 'Conversion rate (must not drop)' },
  trust: { metric: 'Conversion rate', guardrail: 'Add-to-cart rate' },
  navigation_discovery: { metric: 'Product page views per session', guardrail: 'Conversion rate' },
  mobile_ux: { metric: 'Mobile add-to-cart rate', guardrail: 'Mobile conversion rate' },
  // Speed, technical and measurement set-up issues are fixed, not A/B tested.
  speed: null,
  measurement: null,
};

/** How a fix in this category is proven: the A/B test metric + guardrail, or null (fix, then compare). */
export function proofPlanFor(
  category: CheckCategory,
): { metric: string; guardrail: string } | null {
  return METRIC_BY_CATEGORY[category];
}

function firstSentence(s: string): string {
  const t = s.trim().split(/(?<=[.!?])\s/)[0] ?? s;
  return t.replace(/\.$/, '');
}

function lcFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

/** The A/B test that would prove a fix, or null for fixes that are measured before and after. */
export function testIdeaFor(o: Opportunity): TestIdea | null {
  const m = METRIC_BY_CATEGORY[o.finding.category];
  if (!m) return null;
  // Keep the hypothesis readable: the core change only, not the guide's elaboration.
  const change = firstSentence(o.finding.fixGuide.what || o.finding.title).split(' — ')[0] ?? '';
  const because = firstSentence(o.finding.personalizedWhy ?? o.finding.whyItMatters);
  return {
    findingId: o.finding.id,
    checkId: o.finding.checkId,
    category: o.finding.category,
    title: o.finding.personalizedTitle ?? o.finding.title,
    hypothesis: `If we ${lcFirst(change)}, ${lcFirst(m.metric)} will increase, because ${lcFirst(because)}.`,
    primaryMetric: m.metric,
    guardrail: m.guardrail,
    level: o.level,
  };
}

export function buildCroStrategy(input: {
  findings: FindingView[];
  overallScore: number | null;
  counts: { pass: number; fail: number; warning: number; notDetectable: number };
  isLimited: boolean;
  gated: boolean;
}): CroStrategy {
  const { findings, counts } = input;
  const actionable = findings.filter((f) => f.status === 'fail' || f.status === 'warning');
  const opportunities: Opportunity[] = actionable
    .map((f) => {
      const level = levelFor(f);
      return { finding: f, level, ice: iceFor(f), reasoning: reasoningFor(f, level) };
    })
    .sort((a, b) => a.level.localeCompare(b.level) || b.ice.score - a.ice.score);
  const byLevel: CroStrategy['byLevel'] = { P0: [], P1: [], P2: [], P3: [] };
  for (const o of opportunities) byLevel[o.level].push(o);

  const total = counts.pass + counts.fail + counts.warning + counts.notDetectable;
  const verifiable = total - counts.notDetectable;
  const ratio = total > 0 ? verifiable / total : 0;
  const score = input.overallScore;

  let verdict: CroStrategy['verdict'];
  let headline: string;
  if (score == null || ratio < 0.5) {
    verdict = 'unknown';
    headline =
      'We could verify too few checks to grade this store with confidence — treat the findings below as a starting point, not a full verdict.';
  } else if (score >= 80) {
    verdict = 'strong';
    headline = `A solid conversion foundation (score ${score}/100). The remaining gains come from refinement, not repairs.`;
  } else if (score >= 60) {
    verdict = 'fixable';
    headline = `Clear, fixable conversion leaks (score ${score}/100): ${byLevel.P0.length} critical and ${byLevel.P1.length} high-impact issues stand between visitors and checkout.`;
  } else {
    verdict = 'at_risk';
    headline = `Significant conversion barriers (score ${score}/100): ${byLevel.P0.length} critical issues are likely costing sales today and should be fixed before spending more on traffic.`;
  }

  const limitations = [
    'Based on public pages only (home, a collection, a product, cart). Checkout steps behind Shopify’s checkout were not inspected.',
    'No analytics access: actual conversion rate, traffic mix and revenue impact cannot be verified from a URL.',
    'Behavioural conclusions (where shoppers hesitate) need session recordings or heatmaps to confirm.',
  ];
  if (counts.notDetectable > 0)
    limitations.unshift(
      `${counts.notDetectable} of ${total} checks could not be verified and are excluded from the score rather than guessed.`,
    );
  if (input.isLimited)
    limitations.unshift('Not a Shopify store: only platform-independent checks ran.');

  const strengths = findings
    .filter((f) => f.status === 'pass' && f.impact >= 4)
    .sort((a, b) => b.impact - a.impact)
    .slice(0, 4);

  const quick = (o: Opportunity) => o.finding.effort <= 2;
  const roadmap: RoadmapStep[] = [
    { days: 'Days 1–3', focus: 'Critical, quick fixes', items: byLevel.P0.filter(quick) },
    {
      days: 'Days 4–7',
      focus: 'Remaining critical issues and quick high-impact wins',
      items: [...byLevel.P0.filter((o) => !quick(o)), ...byLevel.P1.filter(quick)],
    },
    {
      days: 'Days 8–14',
      focus: 'Larger high-impact changes and the first A/B test',
      items: byLevel.P1.filter((o) => !quick(o)),
    },
  ];

  const tests = [...byLevel.P0, ...byLevel.P1, ...byLevel.P2]
    .map(testIdeaFor)
    .filter((t): t is TestIdea => t !== null)
    .slice(0, 5);

  const measurement = [
    'Record a 14-day baseline before changing anything: conversion rate, add-to-cart rate, checkout initiation, AOV and revenue per session — split by mobile and desktop.',
    'Confirm GA4 e-commerce events fire correctly (view_item, add_to_cart, begin_checkout, purchase); funnel analysis is only as good as these events.',
    'Add a heatmap/session-recording tool (e.g. Microsoft Clarity, free) on product and cart pages to see where shoppers hesitate.',
    'Change one area at a time, or A/B test it, so each fix’s effect can be attributed.',
    'Re-run this audit after the 14-day roadmap to confirm the fixes are detected and the score moved.',
  ];

  return {
    headline,
    verdict,
    strengths,
    topIssues: opportunities.slice(0, 3),
    coverage: { checked: total, verifiable, notDetectable: counts.notDetectable, ratio },
    limitations,
    opportunities,
    byLevel,
    roadmap,
    tests,
    measurement,
  };
}

export function categoryLabel(c: CheckCategory): string {
  return CHECK_CATEGORY_LABELS[c];
}
