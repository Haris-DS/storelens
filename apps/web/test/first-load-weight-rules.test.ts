import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * First-load weight rules (issue #64). Measured on the production build: the assistants' chat
 * client (`ai`, `@ai-sdk/react` and zod, ~110 KB gzipped) shipped with every page through the
 * root layout's website assistant and with every report page, and Recharts (~115 KB gzipped)
 * shipped with the landing page for sample charts far below the fold. Both now load on demand.
 * These checks walk the static import graph of the pages, so a plain import cannot put them back
 * into the first load. They read the sources only (no build needed); `import()` is allowed.
 */
const SRC = path.resolve(import.meta.dirname, '../src');

/** Packages that must not be bundled into a client component reached by a static import. */
const HEAVY_CLIENT_PACKAGES = ['ai', '@ai-sdk/react', 'recharts', '@storelens/ui/charts'];
/** Recharts-backed components of @storelens/ui (a static import makes them a client boundary). */
const CHART_EXPORTS = ['TrendChart', 'RankedBars', 'DonutChart'];

interface StaticImport {
  spec: string;
  names: string[];
}

function staticImports(text: string): StaticImport[] {
  const out: StaticImport[] = [];
  for (const m of text.matchAll(/^import\s+(type\s+)?([\s\S]*?)\s*from\s+['"]([^'"]+)['"]/gm)) {
    if (m[1]) continue; // `import type` is erased at build time
    const names = (/\{([\s\S]*)\}/.exec(m[2] ?? '')?.[1] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('type '))
      .map((s) => s.split(/\s+as\s+/)[0] ?? s);
    out.push({ spec: m[3] ?? '', names });
  }
  return out;
}

function resolveLocal(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const ext of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile() && /\.tsx?$/.test(file)) return file;
  }
  return null;
}

/**
 * Walk the static imports from `entry`. Everything a `'use client'` module imports is bundled
 * for the browser, so heavy packages are reported only in client context; importing a chart
 * component is reported anywhere, because it is a client component itself.
 */
function firstLoadViolations(entry: string): { visited: string[]; violations: string[] } {
  const seen = new Set<string>();
  const violations: string[] = [];
  const visit = (file: string, inClient: boolean) => {
    const text = readFileSync(file, 'utf8');
    const client = inClient || /^\s*['"]use client['"]/.test(text);
    const key = `${file}|${client}`;
    if (seen.has(key)) return;
    seen.add(key);
    const rel = path.relative(SRC, file);
    for (const imp of staticImports(text)) {
      const charts =
        imp.spec === '@storelens/ui' ? imp.names.filter((n) => CHART_EXPORTS.includes(n)) : [];
      if (charts.length) violations.push(`${rel}: ${charts.join(', ')} from @storelens/ui`);
      if (client && HEAVY_CLIENT_PACKAGES.includes(imp.spec))
        violations.push(`${rel}: ${imp.spec}`);
      const local = resolveLocal(file, imp.spec);
      if (local) visit(local, client);
    }
  };
  visit(path.join(SRC, entry), false);
  const visited = [...new Set([...seen].map((k) => path.relative(SRC, k.split('|')[0] ?? '')))];
  return { visited, violations };
}

/** Every route entry: root layout, nested layouts and pages. */
function routeEntries(): string[] {
  return readdirSync(path.join(SRC, 'app'), { recursive: true, encoding: 'utf8' })
    .filter((f) => /(^|\/)(page|layout)\.tsx$/.test(f))
    .map((f) => path.join('app', f));
}

describe('first-load weight rules', () => {
  it('the detector finds chart imports (the signed-in analytics page uses them on purpose)', () => {
    const { violations } = firstLoadViolations('app/app/[storeId]/analytics/page.tsx');
    expect(violations.join('\n')).toMatch(/TrendChart/);
  });

  it('no page or layout loads the assistant chat client up front', () => {
    const entries = routeEntries();
    expect(entries).toContain('app/layout.tsx');
    expect(entries.length).toBeGreaterThan(30);
    const offenders = entries.flatMap((entry) => {
      const { visited, violations } = firstLoadViolations(entry);
      return [
        ...(visited.includes('components/ai/chat-panel.tsx') ? [`${entry}: chat-panel`] : []),
        ...violations.filter((v) => /: (ai|@ai-sdk\/react)$/.test(v)).map((v) => `${entry} → ${v}`),
      ];
    });
    expect(firstLoadViolations('app/layout.tsx').visited).toContain(
      'components/ai/sales-chat-widget.tsx',
    );
    expect(firstLoadViolations('app/demo/page.tsx').visited).toContain(
      'components/ai/report-ai.tsx',
    );
    expect(offenders).toEqual([]);
  });

  it('the root layout and the landing page load no heavy client library up front', () => {
    for (const entry of ['app/layout.tsx', 'app/page.tsx'])
      expect(firstLoadViolations(entry).violations, entry).toEqual([]);
    expect(firstLoadViolations('app/page.tsx').visited).toContain(
      'components/landing/lazy-charts.tsx',
    );
  });
});
