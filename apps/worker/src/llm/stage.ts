import type { CheckContext, CheckDefinition, EvaluatedFinding } from '@storelens/checks';
import type { PrismaClient } from '@storelens/db';
import type { PageCapture } from '@storelens/shared';
import type { Logger } from 'pino';
import type { CaptureArtifacts } from '../browser/capture.js';
import type { Env } from '../env.js';
import { runLlmChecks } from './checks.js';
import { LlmClient } from './client.js';
import { personalizeFindings } from './personalize.js';
import { AnthropicProvider, MockProvider, type LlmProvider } from './provider.js';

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
  /** Test hook: inject a provider (e.g. a scripted MockProvider). */
  provider?: LlmProvider;
}

export interface LlmStageResult {
  findings: EvaluatedFinding[];
  personalization: Map<string, { title: string; why: string }>;
  costCents: number;
  summary: string;
}

export function createProvider(env: Env): LlmProvider {
  if (env.LLM_PROVIDER === 'anthropic' && env.ANTHROPIC_API_KEY)
    return new AnthropicProvider(env.ANTHROPIC_API_KEY);
  return new MockProvider();
}

/** Steps 7 and 9 (LLM parts): vision/DOM checks, then batched personalization. */
export async function runLlmStage(input: LlmStageInput): Promise<LlmStageResult> {
  const provider = input.provider ?? createProvider(input.env);
  const client = new LlmClient({
    provider,
    auditId: input.auditId,
    maxCostCents: input.env.LLM_MAX_COST_CENTS_PER_AUDIT,
    prisma: input.prisma,
    log: input.log,
  });

  const llmFindings = await runLlmChecks({
    client,
    model: input.env.ANTHROPIC_MODEL,
    ctx: input.ctx,
    deferred: input.deferred,
    captures: input.captures,
    artifacts: input.artifacts,
    log: input.log,
  });

  const personalization = await personalizeFindings({
    client,
    model: input.env.ANTHROPIC_FAST_MODEL,
    findings: [...input.findings, ...llmFindings],
    vars: input.ctx.vars,
    log: input.log,
  });

  const judged = llmFindings.filter((f) => f.status !== 'not_detectable').length;
  const summary = `${judged}/${input.deferred.length} AI checks judged, ${personalization.size} findings personalized, ${client.costCents.toFixed(2)}¢${provider.name === 'mock' ? ' (provider: mock)' : ''}`;
  return { findings: llmFindings, personalization, costCents: client.costCents, summary };
}
