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

/** Google models usable for chat, discovered from the key's model list (cached per instance). */
let googleCache: { at: number; ids: string[] } | null = null;

async function googleModelIds(): Promise<string[]> {
  const e = env();
  // An explicit AI_MODEL goes first; otherwise the discovered order (Flash-Lite first) is used
  // and the built-in default is only a fallback when discovery returns nothing.
  const explicit = (e.AI_PROVIDER === 'google' || !e.AI_PROVIDER) && e.AI_MODEL ? [e.AI_MODEL] : [];
  const ordered = (ids: string[]) => [
    ...new Set([...explicit, ...(ids.length ? ids : [DEFAULT_MODEL.google])]),
  ];
  if (googleCache && Date.now() - googleCache.at < 3_600_000) return ordered(googleCache.ids);
  let ids: string[] = [];
  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
      {
        headers: { 'x-goog-api-key': e.GOOGLE_GENERATIVE_AI_API_KEY ?? '' },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (res.ok) {
      const d = (await res.json()) as {
        models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
      };
      const version = (n: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? 0);
      ids = (d.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter(
          (n) =>
            /^gemini-[\d.]+-flash/.test(n) &&
            !/(image|tts|audio|live|embedding|thinking|exp)/i.test(n),
        )
        // Flash-Lite first, newest first: on the free tier the full Flash models are the ones
        // that hit "high demand"; the lighter ones usually still answer.
        .sort(
          (a, b) =>
            Number(b.includes('lite')) - Number(a.includes('lite')) || version(b) - version(a),
        )
        .slice(0, 4);
    }
  } catch {
    /* fall back to the defaults */
  }
  googleCache = { at: Date.now(), ids };
  return ordered(ids);
}

export interface AiCandidate {
  provider: AiProvider;
  id: string;
  model: LanguageModel;
}

/** Every usable model in fallback order: primary provider first, then the others. */
export async function aiModels(): Promise<AiCandidate[]> {
  const e = env();
  const out: AiCandidate[] = [];
  for (const p of configured()) {
    if (p === 'google') {
      const google = createGoogleGenerativeAI({ apiKey: e.GOOGLE_GENERATIVE_AI_API_KEY });
      for (const id of await googleModelIds()) out.push({ provider: p, id, model: google(id) });
    } else if (p === 'groq') {
      const id = e.AI_PROVIDER === 'groq' && e.AI_MODEL ? e.AI_MODEL : DEFAULT_MODEL.groq;
      out.push({ provider: p, id, model: createGroq({ apiKey: e.GROQ_API_KEY })(id) });
    } else {
      const id = e.AI_PROVIDER === 'anthropic' && e.AI_MODEL ? e.AI_MODEL : e.ANTHROPIC_FAST_MODEL;
      out.push({ provider: p, id, model: createAnthropic({ apiKey: e.ANTHROPIC_API_KEY })(id) });
    }
  }
  return out;
}

/** May private store data (Shopify revenue, orders) be sent to this provider? */
export function mayUsePrivateData(provider: AiProvider): boolean {
  return provider === 'anthropic' || env().AI_ALLOW_PRIVATE_DATA;
}

/**
 * Run with the first model that answers: overloaded / rate-limited / retired models are skipped
 * and the next one (another Gemini model, then Groq or Claude) is tried.
 */
export async function withFallback<T>(
  fn: (m: AiCandidate & { abortSignal: AbortSignal }) => Promise<T>,
  { perAttemptMs = 12_000, budgetMs = 50_000 } = {},
): Promise<T> {
  const models = await aiModels();
  if (!models.length) throw new Error('No AI provider configured');
  const started = Date.now();
  let last: unknown;
  for (const m of models) {
    const left = budgetMs - (Date.now() - started);
    if (left < 3_000) break; // stay inside the serverless time limit
    try {
      return await fn({ ...m, abortSignal: AbortSignal.timeout(Math.min(perAttemptMs, left)) });
    } catch (e) {
      last = e;
      console.warn(
        `[ai] ${m.provider}/${m.id} failed, trying next:`,
        (e as Error).message.slice(0, 160),
      );
    }
  }
  throw last ?? new Error('AI time budget exhausted');
}
