import { expect } from 'vitest';
import type { CheckResult, PsiBundle, PsiResult } from '@storelens/shared';
import type { CheckContext, CheckDefinition } from '../src/index.js';

/** Run a rule check's evaluate() and assert it produced a result (not deferred). */
export function evaluate(check: CheckDefinition, ctx: CheckContext): CheckResult {
  if (!check.evaluate) throw new Error(`${check.id} has no evaluate()`);
  const res = check.evaluate(ctx);
  if (res === null) throw new Error(`${check.id} deferred to the LLM`);
  return res;
}

/** Every non-not_detectable result must carry evidence with a merchant-readable note. */
export function expectEvidence(res: CheckResult): void {
  if (res.status === 'not_detectable') return;
  expect(res.evidence.length).toBeGreaterThan(0);
  for (const e of res.evidence) {
    expect(e.note.length).toBeGreaterThan(10);
    expect(e.pageUrl).toMatch(/^https?:\/\//);
  }
}

export function psiResult(
  overrides: Partial<PsiResult['lab']> & {
    field?: PsiResult['field'];
    strategy?: PsiResult['strategy'];
  } = {},
): PsiResult {
  const { field = null, strategy = 'mobile', ...lab } = overrides;
  return {
    strategy,
    url: 'https://fixture.test/',
    fetchedAt: new Date().toISOString(),
    performanceScore: 70,
    lab: {
      lcpMs: 2000,
      cls: 0.05,
      tbtMs: 200,
      fcpMs: 1200,
      speedIndexMs: 2500,
      ttfbMs: 400,
      totalByteWeight: 1_500_000,
      thirdPartyCount: 5,
      thirdPartyBlockingMs: 100,
      ...lab,
    },
    field,
  };
}

export function psiBundle(
  homeMobile: PsiResult | null,
  productMobile: PsiResult | null = null,
): PsiBundle {
  return {
    home: { mobile: homeMobile, desktop: null },
    product: { mobile: productMobile, desktop: null },
  };
}
