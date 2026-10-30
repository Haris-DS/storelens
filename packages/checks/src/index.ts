export { CheckContext, PageView, IDX_ATTR, padBox } from './context.js';
export type { CheckContextInput, StoreInfo } from './context.js';
export { defineCheck, result, LlmCheckOutputSchema } from './define-check.js';
export type {
  CheckDefinition,
  CheckSpec,
  LlmCheckInput,
  LlmCheckOutput,
  LlmCheckSpec,
  LlmImageRef,
} from './define-check.js';
export { runDeterministicChecks, toFinding, checkApplies } from './run.js';
export type { EvaluatedFinding, RunOptions } from './run.js';
export { ALL_CHECKS, getCheck, checksForCategory } from './registry.js';
export * from './lib/index.js';
