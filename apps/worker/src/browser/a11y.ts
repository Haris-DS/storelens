import axeCore, { type AxeResults, type RunOptions } from 'axe-core';
import type { Page } from 'playwright';
import type { PageCapture } from '@storelens/shared';

type A11y = NonNullable<PageCapture['a11y']>;

const IMPACTS = new Set(['minor', 'moderate', 'serious', 'critical']);

/**
 * Run axe-core (WCAG 2.0/2.1 A and AA rules) on the current page and keep a compact summary.
 * The script is injected with page.evaluate (DevTools protocol), so a store's Content Security
 * Policy cannot block it. Never throws: on any failure the capture simply has no `a11y` field.
 */
export async function runAccessibilityScan(
  page: Page,
  timeoutMs = 8_000,
): Promise<A11y | undefined> {
  try {
    const run = (async () => {
      const loaded = await page.evaluate(() => typeof (window as { axe?: unknown }).axe);
      if (loaded !== 'object') await page.evaluate(axeCore.source);
      return page.evaluate(async () => {
        const axe = (
          window as unknown as {
            axe: { run: (ctx: Document, opts: RunOptions) => Promise<AxeResults> };
          }
        ).axe;
        const r = await axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          resultTypes: ['violations'],
        });
        return {
          passes: r.passes.length,
          violations: r.violations.map((v) => ({
            id: v.id,
            impact: v.impact ?? null,
            help: v.help,
            helpUrl: v.helpUrl,
            nodes: v.nodes.length,
            targets: v.nodes.slice(0, 3).map((n) => String(n.target[0] ?? '')),
          })),
        };
      });
    })();
    const timeout = new Promise<undefined>((resolve) =>
      setTimeout(() => resolve(undefined), timeoutMs),
    );
    const result = await Promise.race([run, timeout]);
    if (!result) return undefined;
    return {
      passes: result.passes,
      violations: result.violations.slice(0, 60).map((v) => ({
        id: v.id.slice(0, 100),
        impact:
          v.impact && IMPACTS.has(v.impact)
            ? (v.impact as A11y['violations'][number]['impact'])
            : null,
        help: v.help.slice(0, 300),
        helpUrl: v.helpUrl.slice(0, 500),
        nodes: v.nodes,
        targets: v.targets
          .filter(Boolean)
          .map((t) => t.slice(0, 500))
          .slice(0, 3),
      })),
    };
  } catch {
    return undefined;
  }
}
