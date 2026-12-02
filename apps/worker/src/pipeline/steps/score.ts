import type { EvaluatedFinding } from '@storelens/checks';
import { computeCategoryScores, computeOverallScore, type CategoryScores } from '@storelens/shared';

export interface ScoreResult {
  categoryScores: CategoryScores;
  overallScore: number | null;
}

/** Step 8 — score & prioritize (PRD §4). priorityScore is already on each finding. */
export function scoreFindings(findings: readonly EvaluatedFinding[]): ScoreResult {
  // The store score covers the store; checks on a pasted landing page are scored separately in
  // the report ("Your page") so one blog post cannot move the store's grade.
  const categoryScores = computeCategoryScores(
    findings
      .filter((f) => f.check.pageType !== 'landing')
      .map((f) => ({
        category: f.check.category,
        status: f.status,
        impact: f.impact,
        confidence: f.confidence,
      })),
  );
  return { categoryScores, overallScore: computeOverallScore(categoryScores) };
}
