import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CheckDefinitionMetaSchema, templateVariables } from '@storelens/shared';
import { ALL_CHECKS } from '../src/index.js';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts') && entry !== 'index.ts')
      out.push(full);
  }
  return out;
}

const CHECKS_DIR = path.resolve(import.meta.dirname, '../src/checks');
const KNOWN_VARS = new Set([
  'storeName',
  'storeDomain',
  'themeName',
  'productName',
  'productUrl',
  'collectionName',
  'currency',
  'freeShippingThreshold',
]);

describe('check registry', () => {
  it('registers every check file under src/checks exactly once', () => {
    const files = walk(CHECKS_DIR).map((f) => path.basename(f, '.ts'));
    const ids = ALL_CHECKS.map((c) => c.id);
    // File name convention: <area>.<name>.ts === check id.
    expect([...ids].sort()).toEqual([...files].sort());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has schema-valid metadata and only known template variables', () => {
    for (const check of ALL_CHECKS) {
      expect(() => CheckDefinitionMetaSchema.parse(check.meta)).not.toThrow();
      const guide = check.fixGuide;
      const strings = [
        guide.what,
        guide.why,
        guide.freeOption,
        guide.appOption,
        guide.measure,
        ...guide.steps,
      ];
      for (const s of strings) {
        for (const v of templateVariables(s)) {
          expect(KNOWN_VARS.has(v), `${check.id} uses unknown template variable {{${v}}}`).toBe(
            true,
          );
        }
      }
    }
  });
});
