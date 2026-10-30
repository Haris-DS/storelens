import type { CheckDefinition } from './define-check.js';

/**
 * Every check must be listed here (test/registry.test.ts asserts that every file under
 * src/checks is registered). Order determines report order within a category.
 */
export const ALL_CHECKS: readonly CheckDefinition[] = [];

export function getCheck(id: string): CheckDefinition | undefined {
  return ALL_CHECKS.find((c) => c.id === id);
}

export function checksForCategory(category: CheckDefinition['category']): CheckDefinition[] {
  return ALL_CHECKS.filter((c) => c.category === category);
}
