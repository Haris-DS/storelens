import { z } from 'zod';
import {
  CheckDefinitionMetaSchema,
  CheckResultSchema,
  type CheckDefinitionMeta,
  type CheckDefinitionMetaInput,
  type CheckResult,
  type Device,
  type PageType,
} from '@storelens/shared';
import type { CheckContext } from './context';

/** Strict JSON the LLM must return for a vision/DOM judgment (PRD §7). */
export const LlmCheckOutputSchema = z.object({
  status: z.enum(['pass', 'fail', 'warning', 'not_detectable']),
  confidence: z.number().min(0).max(1),
  evidence: z.object({
    /** Where on the screenshot, e.g. "top third of the mobile homepage screenshot". */
    region: z.string().min(1).max(200),
    /** Verbatim text visible in the screenshot/DOM excerpt that supports the judgment. */
    quote: z.string().max(300).optional(),
    note: z.string().min(1).max(500),
  }),
  reasoning: z.string().max(400),
});
export type LlmCheckOutput = z.infer<typeof LlmCheckOutputSchema>;

/** Images the worker should attach to the LLM call. */
export interface LlmImageRef {
  pageType: PageType;
  device: Device;
  kind: 'aboveFold' | 'fullPage';
}

export interface LlmCheckInput {
  images: LlmImageRef[];
  /** Text excerpt (DOM/body text) to include; keep short — it is billed per token. */
  text: string;
  /** Extra per-check instructions appended to the versioned prompt file. */
  instructions?: string;
}

export interface LlmCheckSpec {
  /** Name of the prompt template file (without version/extension) in apps/worker/src/llm/prompts. */
  promptName: string;
  promptVersion: number;
  /** Build the LLM input from the context. Return null when the check cannot run (e.g. page missing). */
  buildInput(ctx: CheckContext): LlmCheckInput | null;
  /** Turn validated LLM output into a CheckResult (adds page/device metadata). */
  interpret(output: LlmCheckOutput, ctx: CheckContext): CheckResult;
}

/** Authoring shape: metadata as written in a check file (zod defaults may be omitted). */
export interface CheckSpec extends CheckDefinitionMetaInput {
  /**
   * Deterministic evaluation. For `llm` checks this may be omitted or return `null` to
   * defer to the LLM; for `hybrid` checks a non-null result short-circuits the LLM.
   */
  evaluate?(ctx: CheckContext): CheckResult | null;
  llm?: LlmCheckSpec;
}

export interface CheckDefinition extends CheckDefinitionMeta {
  readonly meta: CheckDefinitionMeta;
  evaluate?(ctx: CheckContext): CheckResult | null;
  llm?: LlmCheckSpec;
}

/**
 * Define a check. Validates the static metadata at definition time so a malformed check
 * fails the test suite immediately, and enforces the method/implementation contract.
 */
export function defineCheck(spec: CheckSpec): CheckDefinition {
  const { evaluate, llm, ...rest } = spec;
  const meta = CheckDefinitionMetaSchema.parse(rest);

  if (meta.method === 'rule' && !evaluate) {
    throw new Error(`check ${meta.id}: method "rule" requires evaluate()`);
  }
  if (meta.method === 'llm' && !llm) {
    throw new Error(`check ${meta.id}: method "llm" requires an llm spec`);
  }
  if (meta.method === 'hybrid' && (!llm || !evaluate)) {
    throw new Error(`check ${meta.id}: method "hybrid" requires both evaluate() and an llm spec`);
  }
  if (meta.method === 'rule' && llm) {
    throw new Error(`check ${meta.id}: method "rule" must not declare an llm spec`);
  }

  return { ...meta, meta, evaluate, llm };
}

/** Convenience constructors for results. */
export const result = {
  pass(evidence: CheckResult['evidence'], extra: Partial<CheckResult> = {}): CheckResult {
    return CheckResultSchema.parse({ status: 'pass', confidence: 1, evidence, ...extra });
  },
  fail(evidence: CheckResult['evidence'], extra: Partial<CheckResult> = {}): CheckResult {
    return CheckResultSchema.parse({ status: 'fail', confidence: 1, evidence, ...extra });
  },
  warning(evidence: CheckResult['evidence'], extra: Partial<CheckResult> = {}): CheckResult {
    return CheckResultSchema.parse({ status: 'warning', confidence: 0.8, evidence, ...extra });
  },
  notDetectable(summary: string, extra: Partial<CheckResult> = {}): CheckResult {
    return CheckResultSchema.parse({
      status: 'not_detectable',
      confidence: 0,
      evidence: [],
      summary,
      ...extra,
    });
  },
};
