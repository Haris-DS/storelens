import type { CheckContext, CheckDefinition, EvaluatedFinding } from '@storelens/checks';
import { result, toFinding } from '@storelens/checks';
import type { PrismaClient } from '@storelens/db';
import type { PageCapture } from '@storelens/shared';
import type { Logger } from 'pino';
import type { CaptureArtifacts } from '../browser/capture.js';
import type { Env } from '../env.js';

export interface LlmStageInput {
  auditId: string;
  env: Env;
  ctx: CheckContext;
  deferred: CheckDefinition[];
  findings: EvaluatedFinding[];
  captures: PageCapture[];
  artifacts: Map<string, CaptureArtifacts>;
  prisma?: PrismaClient;
  log: Logger;
}

export interface LlmStageResult {
  findings: EvaluatedFinding[];
  personalization: Map<string, { title: string; why: string }>;
  costCents: number;
  summary: string;
}

/**
 * Steps 7 and 9 (LLM parts). The full implementation (Anthropic client, prompt files, zod
 * output validation, caching, cost logging) lands in the next commit; this version resolves
 * every deferred check as not_detectable and performs no personalization, which is exactly
 * the behaviour of LLM_PROVIDER=mock.
 */
export async function runLlmStage(input: LlmStageInput): Promise<LlmStageResult> {
  const findings = input.deferred.map((check) =>
    toFinding(
      check.meta,
      result.notDetectable(
        'This check needs an AI review, which was not available for this audit.',
      ),
      input.ctx.vars,
      { viaLlm: true },
    ),
  );
  return {
    findings,
    personalization: new Map(),
    costCents: 0,
    summary: input.deferred.length
      ? `${input.deferred.length} AI checks skipped (provider: ${input.env.LLM_PROVIDER})`
      : 'no AI checks needed',
  };
}
