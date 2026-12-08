import type { CheckContext, CheckDefinition, EvaluatedFinding } from '@storelens/checks';
import type { PrismaClient } from '@storelens/db';
import type { PageCapture } from '@storelens/shared';
import type { Logger } from 'pino';
import type { CaptureArtifacts } from '../browser/capture';
import type { Env } from '../env';
import { runLlmChecks } from './checks';
import { LlmClient } from './client';
import { personalizeFindings } from './personalize';
import { GeminiProvider } from './gemini';
import { FallbackProvider, OpenAiCompatibleProvider } from './openai-compat';
import { AnthropicProvider, MockProvider, type LlmProvider } from './provider';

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
  /** Every AI call must finish by this time (ms since epoch); see LlmClientOptions.deadline. */
  deadline?: number;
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
  if (env.LLM_PROVIDER === 'gemini' && env.GOOGLE_GENERATIVE_AI_API_KEY)
    return new GeminiProvider(env.GOOGLE_GENERATIVE_AI_API_KEY, env.GEMINI_MODEL);
  if (env.LLM_PROVIDER === 'free') {
    const chain: Array<LlmProvider & { supportsImages?: boolean }> = [];
    if (env.GOOGLE_GENERATIVE_AI_API_KEY)
      chain.push(new GeminiProvider(env.GOOGLE_GENERATIVE_AI_API_KEY, env.GEMINI_MODEL));
    if (env.OPENROUTER_API_KEY)
      chain.push(
        new OpenAiCompatibleProvider({
          name: 'openrouter',
          baseUrl: 'https://openrouter.ai/api/v1',
          apiKey: env.OPENROUTER_API_KEY,
          model: env.OPENROUTER_MODEL,
          vision: true,
          extraHeaders: { 'X-Title': 'StoreLens' },
        }),
      );
    if (env.GROQ_API_KEY)
      chain.push(
        new OpenAiCompatibleProvider({
          name: 'groq',
          baseUrl: 'https://api.groq.com/openai/v1',
          apiKey: env.GROQ_API_KEY,
          model: env.GROQ_MODEL,
          vision: env.GROQ_VISION,
        }),
      );
    if (chain.length > 0) return new FallbackProvider(chain);
  }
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
    deadline: input.deadline,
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
