import type { EvaluatedFinding } from '@storelens/checks';
import { computeCategoryScores, computeOverallScore, type CategoryScores } from '@storelens/shared';

export interface ScoreResult {
  categoryScores: CategoryScores;
  overallScore: number | null;
}

/** Step 8 — score & prioritize (PRD §4). priorityScore is already on each finding. */
export function scoreFindings(findings: readonly EvaluatedFinding[]): ScoreResult {
  const categoryScores = computeCategoryScores(
    findings.map((f) => ({
      category: f.check.category,
      status: f.status,
      impact: f.impact,
      confidence: f.confidence,
    })),
  );
  return { categoryScores, overallScore: computeOverallScore(categoryScores) };
}
