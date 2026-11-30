/** Semantic colour for a 0–100 score (shared by dials, bars and badges; server- and client-safe). */
export function scoreColor(score: number | null): string {
  if (score == null) return 'var(--muted-foreground)';
  if (score >= 80) return 'var(--success)';
  if (score >= 60) return 'var(--warning)';
  return 'var(--destructive)';
}
