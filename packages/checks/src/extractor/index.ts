import type { DomSnapshot } from '@storelens/shared';
import { DEFAULT_EXTRACT_OPTIONS, extractDomSnapshot, type ExtractOptions } from './extract';

export { DEFAULT_EXTRACT_OPTIONS, extractDomSnapshot } from './extract';
export type { ExtractOptions } from './extract';

/** The subset of Playwright's `Page` the extractor needs (keeps this package free of a hard Playwright dependency). */
export interface EvaluatePage {
  evaluate<R, A>(pageFunction: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  evaluate<R>(expression: string): Promise<R>;
}

/**
 * Installed in the page before the extractor runs. Bundlers that enable esbuild's `keepNames`
 * (tsx does, unconditionally) rewrite function expressions as `__name(fn, "name")`; that helper
 * lives in the Node module scope, so a serialized function throws `ReferenceError: __name is
 * not defined` inside the browser. A string expression is immune to the same rewrite.
 */
const KEEP_NAMES_SHIM =
  "if (typeof globalThis.__name !== 'function') { globalThis.__name = function (fn) { return fn; }; }";

/**
 * Run the DOM extractor inside a page. Always use this instead of
 * `page.evaluate(extractDomSnapshot, …)` so the result does not depend on how the host
 * process was compiled.
 */
export async function runDomExtractor(
  page: EvaluatePage,
  options: ExtractOptions = DEFAULT_EXTRACT_OPTIONS,
): Promise<DomSnapshot> {
  await page.evaluate(KEEP_NAMES_SHIM);
  return page.evaluate(extractDomSnapshot, options);
}
