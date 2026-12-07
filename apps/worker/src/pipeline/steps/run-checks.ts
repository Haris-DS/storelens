import {
  ALL_CHECKS,
  CheckContext,
  runDeterministicChecks,
  unusablePageReason,
  type CheckDefinition,
  type EvaluatedFinding,
} from '@storelens/checks';
import type { FixGuideVars, PageCapture, PlatformInfo, PsiBundle } from '@storelens/shared';
import type { Logger } from 'pino';

export interface RunChecksInput {
  store: { url: string; domain: string; hostname: string };
  platform: PlatformInfo;
  captures: PageCapture[];
  psi: PsiBundle | null;
  log: Logger;
}

export interface RunChecksResult {
  ctx: CheckContext;
  findings: EvaluatedFinding[];
  deferred: CheckDefinition[];
  vars: FixGuideVars;
}

/** Store-level template variables for fix guides (ADR-006), derived from captures. */
export function deriveStoreVars(input: Omit<RunChecksInput, 'log'>): FixGuideVars {
  // Never name the store after a bot check or error page ("Just a moment...").
  const usable = input.captures.filter((c) => unusablePageReason(c) === null);
  const home = usable.find((c) => c.pageType === 'home');
  const product = usable.find((c) => c.pageType === 'product');
  const collection = usable.find((c) => c.pageType === 'collection');
  const vars: FixGuideVars = {
    storeDomain: input.store.domain,
    storeName:
      home?.dom.meta['og:site_name'] ??
      home?.dom.shopify?.shop?.replace(/\.myshopify\.com$/, '') ??
      home?.dom.title.split(/[|–—-]/)[0]?.trim() ??
      input.store.domain,
    themeName: input.platform.shopify?.themeName ?? home?.dom.shopify?.theme?.name ?? undefined,
    currency: input.platform.shopify?.currency ?? home?.dom.shopify?.currency ?? undefined,
  };
  if (product) {
    vars.productName =
      product.product?.title ?? product.dom.headings.find((h) => h.level === 1)?.text ?? undefined;
    vars.productUrl = product.finalUrl;
  }
  if (collection) {
    vars.collectionName = collection.dom.headings.find((h) => h.level === 1)?.text ?? undefined;
  }
  // Drop empty strings so template fallbacks apply.
  for (const key of Object.keys(vars) as Array<keyof FixGuideVars>) {
    if (!vars[key] || !String(vars[key]).trim()) delete vars[key];
  }
  return vars;
}

/** Step 6 — run every applicable deterministic check (PRD §2.3). Pure apart from logging. */
export function runChecks(input: RunChecksInput): RunChecksResult {
  const vars = deriveStoreVars(input);
  const ctx = new CheckContext({
    store: input.store,
    platform: input.platform,
    pages: input.captures,
    psi: input.psi,
    vars,
  });
  if (ctx.excludedPages.length > 0)
    input.log.warn(
      {
        excluded: ctx.excludedPages.map((p) => ({
          pageType: p.capture.pageType,
          device: p.capture.device,
          httpStatus: p.capture.httpStatus,
          reason: p.reason,
        })),
      },
      'captures not usable; checks of those pages are not verifiable',
    );
  const { findings, deferred } = runDeterministicChecks(ALL_CHECKS, ctx, {
    onError: (checkId, error) =>
      input.log.warn({ checkId, err: error }, 'check threw; marked not_detectable'),
  });
  input.log.info(
    {
      total: findings.length,
      deferred: deferred.length,
      pass: findings.filter((f) => f.status === 'pass').length,
      fail: findings.filter((f) => f.status === 'fail').length,
      warning: findings.filter((f) => f.status === 'warning').length,
      notDetectable: findings.filter((f) => f.status === 'not_detectable').length,
    },
    'deterministic checks complete',
  );
  return { ctx, findings, deferred, vars };
}
