import 'server-only';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import type { LanguageModel } from 'ai';
import { env } from '../env';

export type AiProvider = 'google' | 'groq' | 'anthropic';

const DEFAULT_MODEL: Record<AiProvider, string> = {
  // Free tier on Google AI Studio; strong at structured output and tool calls.
  google: 'gemini-3.8-flash',
  // Free tier on Groq; very fast open model.
  groq: 'llama-3.3-70b-versatile',
  anthropic: 'claude-haiku-5-5',
};

function configured(): AiProvider[] {
  const e = env();
  const has: Record<AiProvider, boolean> = {
    google: Boolean(e.GOOGLE_GENERATIVE_AI_API_KEY),
    groq: Boolean(e.GROQ_API_KEY),
    anthropic: Boolean(e.ANTHROPIC_API_KEY),
  };
  const order: AiProvider[] = ['google', 'groq', 'anthropic'];
  const preferred = e.AI_PROVIDER && has[e.AI_PROVIDER] ? [e.AI_PROVIDER] : [];
  return [...preferred, ...order.filter((p) => has[p] && !preferred.includes(p))];
}

/**
 * Is any AI provider configured? Reads only the key variables (not the full validated env), so
 * it is safe in the root layout during static prerendering.
 */
export function aiConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.ANTHROPIC_API_KEY,
  );
}

function build(p: AiProvider, primary: boolean): LanguageModel {
  const e = env();
  const id =
    primary && e.AI_MODEL
      ? e.AI_MODEL
      : p === 'anthropic'
        ? e.ANTHROPIC_FAST_MODEL
        : DEFAULT_MODEL[p];
  if (p === 'google')
    return createGoogleGenerativeAI({ apiKey: e.GOOGLE_GENERATIVE_AI_API_KEY })(id);
  if (p === 'groq') return createGroq({ apiKey: e.GROQ_API_KEY })(id);
  return createAnthropic({ apiKey: e.ANTHROPIC_API_KEY })(id);
}

/** Models in fallback order (primary first). */
export function aiModels(): Array<{ provider: AiProvider; model: LanguageModel }> {
  return configured().map((p, i) => ({ provider: p, model: build(p, i === 0) }));
}

export function primaryModel(): { provider: AiProvider; model: LanguageModel } | null {
  return aiModels()[0] ?? null;
}

/** May private store data (Shopify revenue, orders) be sent to this provider? */
export function mayUsePrivateData(provider: AiProvider): boolean {
  return provider === 'anthropic' || env().AI_ALLOW_PRIVATE_DATA;
}

/** Run with the primary model, falling back to the next provider on errors (e.g. rate limits). */
export async function withFallback<T>(
  fn: (m: { provider: AiProvider; model: LanguageModel }) => Promise<T>,
): Promise<T> {
  const models = aiModels();
  if (!models.length) throw new Error('No AI provider configured');
  let last: unknown;
  for (const m of models) {
    try {
      return await fn(m);
    } catch (e) {
      last = e;
      console.warn(`[ai] ${m.provider} failed, trying next`, (e as Error).message);
    }
  }
  throw last;
}
