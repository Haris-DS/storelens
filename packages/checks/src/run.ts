import {
  CheckResultSchema,
  computePriorityScore,
  renderFixGuide,
  type CheckDefinitionMeta,
  type CheckResult,
  type FixGuide,
  type FixGuideVars,
  type Platform,
} from '@storelens/shared';
import type { CheckContext } from './context';
import type { CheckDefinition } from './define-check';

/** A check result enriched with everything the persistence layer needs. */
export interface EvaluatedFinding {
  check: CheckDefinitionMeta;
  /** Merchant-facing title and reason: the check's own, unless the result brought its own advice. */
  title: string;
  whyItMatters: string;
  status: CheckResult['status'];
  confidence: number;
  impact: number;
  effort: number;
  priorityScore: number;
  evidence: CheckResult['evidence'];
  summary: string | null;
  fixGuide: FixGuide;
  /** Variables used to render the fix guide (store + check-specific). */
  vars: FixGuideVars;
  isAov: boolean;
  /** Set when the result came from an LLM call (for cost attribution / UI label). */
  viaLlm: boolean;
  /** Internal error message when evaluate() threw (status becomes not_detectable). */
  error?: string;
}

/** Whether a check applies to the audited platform (PRD §6 "Limited audit"). */
export function checkApplies(check: CheckDefinitionMeta, platform: Platform): boolean {
  if (check.appliesTo.includes('*')) return true;
  return check.appliesTo.includes(platform as 'shopify');
}

export interface RunOptions {
  /** Called when a check throws or returns an invalid result. */
  onError?(checkId: string, error: unknown): void;
}

/**
 * Run the deterministic part of every applicable check. Never throws: a check that throws
 * or returns invalid data yields a `not_detectable` finding with the error recorded.
 * Checks that defer to the LLM (`evaluate` missing or returning null) are returned in
 * `deferred` for the worker to complete.
 *
 * One gate for every check: when each capture of the page a check inspects (its `pageType`)
 * is unusable — an HTTP error, bot check, password or "Access denied" page, or for cart
 * checks an empty cart — the check is not run (nor sent to the LLM) and is reported as not
 * verifiable with that reason. Checks never see those captures either (see `CheckContext`).
 */
export function runDeterministicChecks(
  checks: readonly CheckDefinition[],
  ctx: CheckContext,
  options: RunOptions = {},
): { findings: EvaluatedFinding[]; deferred: CheckDefinition[] } {
  const findings: EvaluatedFinding[] = [];
  const deferred: CheckDefinition[] = [];

  const hasLanding =
    ctx.pages.some((p) => p.pageType === 'landing') ||
    ctx.excludedPages.some((p) => p.capture.pageType === 'landing');
  // Cart checks judge what a filled cart shows, so they never see an empty one.
  let cartCtx: CheckContext | undefined;
  for (const check of checks) {
    if (!checkApplies(check.meta, ctx.platform.platform)) continue;
    // Page checks for a pasted landing page only exist when the merchant pasted one.
    if (check.meta.pageType === 'landing' && !hasLanding) continue;

    const checkCtx = check.meta.pageType === 'cart' ? (cartCtx ??= ctx.withoutEmptyCarts()) : ctx;
    const blocked = checkCtx.unverifiableReason(check.meta.pageType);
    if (blocked) {
      findings.push(toFinding(check.meta, notVerifiable(blocked), ctx.vars));
      continue;
    }

    if (!check.evaluate) {
      deferred.push(check);
      continue;
    }

    let raw: CheckResult | null;
    try {
      raw = check.evaluate(checkCtx);
    } catch (error) {
      options.onError?.(check.id, error);
      findings.push(
        toFinding(
          check.meta,
          errorResult('The check could not be completed for this page.'),
          ctx.vars,
          {
            error: errorMessage(error),
          },
        ),
      );
      continue;
    }

    if (raw === null) {
      if (check.llm) deferred.push(check);
      else {
        findings.push(
          toFinding(check.meta, errorResult('The check returned no result.'), ctx.vars, {
            error: 'evaluate() returned null without an llm spec',
          }),
        );
      }
      continue;
    }

    findings.push(toFinding(check.meta, raw, ctx.vars));
  }

  return { findings, deferred };
}

/** Convert a (possibly invalid) CheckResult into an EvaluatedFinding. */
export function toFinding(
  meta: CheckDefinitionMeta,
  raw: CheckResult,
  storeVars: FixGuideVars,
  extra: { viaLlm?: boolean; error?: string } = {},
): EvaluatedFinding {
  const parsed = CheckResultSchema.safeParse(raw);
  const res: CheckResult = parsed.success
    ? parsed.data
    : errorResult('The check produced an invalid result and was marked not detectable.');
  const error = parsed.success ? extra.error : (extra.error ?? parsed.error.message);

  const impact = res.impact ?? meta.defaultImpact;
  const effort = res.effort ?? meta.defaultEffort;
  const vars: FixGuideVars = { ...storeVars, ...(res.vars ?? {}) };

  const advice = res.advice ?? meta;

  const finding: EvaluatedFinding = {
    check: meta,
    title: advice.title,
    whyItMatters: advice.whyItMatters,
    status: res.status,
    confidence: res.confidence,
    impact,
    effort,
    priorityScore: res.status === 'pass' ? 0 : computePriorityScore(impact, effort, res.confidence),
    evidence: res.evidence,
    summary: res.summary ?? null,
    fixGuide: renderFixGuide(advice.fixGuide, vars),
    vars,
    isAov: meta.tags.includes('aov'),
    viaLlm: extra.viaLlm ?? false,
  };
  if (error) finding.error = error;
  return finding;
}

function errorResult(summary: string): CheckResult {
  return { status: 'not_detectable', confidence: 0, evidence: [], summary };
}

/** The page a check needs was unusable: not verifiable, with the reason shown to the merchant. */
function notVerifiable(reason: string): CheckResult {
  return { status: 'not_detectable', confidence: 0, evidence: [], summary: reason.slice(0, 300) };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
