import type { CheckResult, PsiResult } from '@storelens/shared';
import type { CheckContext } from '../context';
import { result } from '../define-check';

export interface PsiMetricSpec {
  /** Metric label shown in evidence, e.g. "Total blocking time (mobile)". */
  name: string;
  unit: 'ms' | 'bytes';
  /** Values below `good` pass, below `poor` warn, otherwise fail. */
  good: number;
  poor: number;
  /** Read the value (and whether it came from real-user data) from one PSI run. */
  pick: (psi: PsiResult) => { value: number; field: boolean } | null;
  /** Shown when no run has a value. */
  missing: string;
  /** One-line description of the measured value for the summary. */
  describe: (formatted: string, source: string) => string;
}

const fmt = (v: number, unit: 'ms' | 'bytes') =>
  unit === 'ms'
    ? v >= 1000
      ? `${(v / 1000).toFixed(1)}s`
      : `${Math.round(v)}ms`
    : v >= 1_000_000
      ? `${(v / 1_000_000).toFixed(1)} MB`
      : `${Math.round(v / 1000)} KB`;

/**
 * Shared evaluation for PageSpeed Insights metrics: mobile home first, then mobile product.
 * Evidence records the metric, the threshold and whether it came from real users (CrUX) or the
 * Lighthouse lab run — never mixed.
 */
export function evaluatePsiMetric(ctx: CheckContext, spec: PsiMetricSpec): CheckResult {
  const runs = [ctx.psi?.home.mobile, ctx.psi?.product.mobile].filter((r): r is PsiResult =>
    Boolean(r),
  );
  if (!runs.length)
    return result.notDetectable('PageSpeed Insights data was not available for this store.');
  let picked: { run: PsiResult; value: number; field: boolean } | null = null;
  for (const run of runs) {
    const v = spec.pick(run);
    if (v) {
      picked = { run, ...v };
      break;
    }
  }
  if (!picked) return result.notDetectable(spec.missing);

  const { run, value, field } = picked;
  const source = field ? 'real-user (CrUX) data' : 'Lighthouse lab test';
  const formatted = fmt(value, spec.unit);
  const metric = {
    name: spec.name,
    value: Math.round(value),
    unit: spec.unit === 'ms' ? 'ms' : 'bytes',
    threshold: spec.good,
    comparator: '<' as const,
  };
  const note = `${spec.describe(formatted, source)} Measured by PageSpeed Insights for ${run.url}.`;
  const page = ctx.anyPage('home') ?? ctx.anyPage('product') ?? ctx.pages[0];
  const evidence = page
    ? [page.evidenceMetric(metric, note)]
    : [{ kind: 'metric' as const, pageType: 'home' as const, pageUrl: run.url, metric, note }];
  const summary = spec.describe(formatted, source);
  if (value < spec.good) return result.pass(evidence, { summary });
  if (value < spec.poor)
    return result.warning(evidence, { summary, confidence: field ? 0.9 : 0.8 });
  return result.fail(evidence, { summary, confidence: field ? 0.95 : 0.85 });
}
