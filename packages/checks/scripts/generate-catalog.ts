/**
 * Generates docs/checks-catalog.md from the check registry so the documented catalog can never
 * drift from the code. Run with `pnpm --filter @storelens/checks catalog`.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CHECK_CATEGORIES,
  CHECK_CATEGORY_LABELS,
  hoursForCheck,
  type CheckCategory,
} from '@storelens/shared';
import * as prettier from 'prettier';
import { ALL_CHECKS } from '../src/registry';

const out = path.resolve(import.meta.dirname, '../../../docs/checks-catalog.md');

const lines: string[] = [
  '# Check catalog',
  '',
  '> Generated from `packages/checks/src/registry.ts` by `pnpm --filter @storelens/checks catalog`. Do not edit by hand.',
  '',
  `Total checks: **${ALL_CHECKS.length}** (${ALL_CHECKS.filter((c) => c.method === 'rule').length} rule, ${ALL_CHECKS.filter((c) => c.method === 'llm').length} LLM, ${ALL_CHECKS.filter((c) => c.method === 'hybrid').length} hybrid).`,
  '',
  '| Category | Checks |',
  '| --- | --- |',
  ...CHECK_CATEGORIES.map(
    (cat) =>
      `| ${CHECK_CATEGORY_LABELS[cat]} | ${ALL_CHECKS.filter((c) => c.category === cat).length} |`,
  ),
  '',
  '## Columns',
  '',
  '- **Method**: `rule` = deterministic, `llm` = vision/DOM judgment by the model, `hybrid` = rule first, LLM for ambiguous cases.',
  '- **Impact / Effort**: defaults 1–5 (PRD §4); a check may override them per finding.',
  '- **Applies to**: `shopify` only, or `*` (also runs in “Limited audit” mode for non-Shopify stores).',
  '- **Owner / Hours**: who typically implements the fix and the typical time (Phase 2 action plan).',
  '- **Uplift**: sourced relative uplift range used for revenue estimates (Phase 2, ADR-015); “—” means no estimate is shown for this check.',
  '',
];

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

for (const cat of CHECK_CATEGORIES as readonly CheckCategory[]) {
  const checks = ALL_CHECKS.filter((c) => c.category === cat);
  if (checks.length === 0) continue;
  lines.push(`## ${CHECK_CATEGORY_LABELS[cat]}`, '');
  lines.push(
    '| Id | Title | Page | Devices | Method | Impact | Effort | Applies to | Tags | Owner | Hours | Uplift |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const c of checks) {
    const uplift = c.meta.uplift
      ? `${pct(c.meta.uplift.low)}–${pct(c.meta.uplift.high)} ${c.meta.uplift.metric === 'aov' ? 'AOV' : 'CR'}`
      : '—';
    lines.push(
      `| \`${c.id}\` | ${c.title} | ${c.pageType} | ${c.devices.join(', ')} | ${c.method} | ${c.defaultImpact} | ${c.defaultEffort} | ${c.appliesTo.join(', ')} | ${c.tags.join(', ') || '—'} | ${c.meta.ownerType} | ${hoursForCheck(c.meta)} | ${uplift} |`,
    );
  }
  lines.push('');
  for (const c of checks) {
    lines.push(`### \`${c.id}\` — ${c.title}`, '');
    lines.push(`*Why it matters:* ${c.whyItMatters}`, '');
    lines.push(`**Fix:** ${c.fixGuide.what}`, '');
    lines.push('Steps:', '');
    c.fixGuide.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
    lines.push(
      '',
      `- *Free option:* ${c.fixGuide.freeOption}`,
      `- *App option:* ${c.fixGuide.appOption}`,
      `- *Measure:* ${c.fixGuide.measure}`,
    );
    if (c.meta.uplift) {
      lines.push(
        `- *Revenue estimate basis:* ${pct(c.meta.uplift.low)}–${pct(c.meta.uplift.high)} relative ${c.meta.uplift.metric === 'aov' ? 'AOV' : 'conversion-rate'} uplift — ${c.meta.uplift.source.note} ([source](${c.meta.uplift.source.url}))`,
      );
    }
    lines.push('');
  }
}

// Format with the repository Prettier config so the committed file equals the generated one
// (CI runs this script and fails on any diff).
const prettierConfig = (await prettier.resolveConfig(out)) ?? {};
const markdown = await prettier.format(`${lines.join('\n')}\n`, {
  ...prettierConfig,
  parser: 'markdown',
});
writeFileSync(out, markdown);
console.log(`Wrote ${path.relative(process.cwd(), out)} (${ALL_CHECKS.length} checks)`);
