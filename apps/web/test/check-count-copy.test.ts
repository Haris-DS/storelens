import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ALL_CHECKS } from '@storelens/checks';
import { describe, expect, it } from 'vitest';

/**
 * Public copy about the number of checks must match what the audit does (AGENTS.md: count the
 * registry before changing it). The registry holds every check, but no audit runs all of them:
 * page checks need a pasted page, some checks are Shopify-only and measurement checks are not
 * scored. So the full count may only describe the library, never "per audit", and never "N+".
 */
const read = (rel: string) =>
  readFileSync(path.resolve(import.meta.dirname, '../src', rel), 'utf8');

describe('landing copy about the number of checks', () => {
  it('never adds "+" to the registry count', () => {
    for (const rel of ['app/page.tsx', 'components/landing/faq.tsx'])
      expect(read(rel)).not.toMatch(/ALL_CHECKS\.length\}?\s*\+/);
  });

  it('describes the full count as the library, not as checks per audit', () => {
    const home = read('app/page.tsx');
    expect(home).toContain("label: 'Checks in the audit library'");
    expect(home).not.toMatch(/Checks per audit/);
  });

  it('the FAQ says "up to" for the store checks an audit runs', () => {
    expect(read('components/landing/faq.tsx')).toContain('We run up to ${STORE_CHECKS} checks');
  });

  // When a check is added, re-read the landing and FAQ copy, then update these numbers.
  it('the numbers come from the registry: 61 registered, 5 page checks', () => {
    const page = ALL_CHECKS.filter((c) => c.meta.pageType === 'landing').length;
    expect(ALL_CHECKS.length).toBe(61);
    expect(page).toBe(5);
    expect(ALL_CHECKS.length - page).toBe(56);
  });
});
