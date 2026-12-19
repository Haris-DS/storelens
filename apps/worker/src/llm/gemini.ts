import { z } from 'zod';
import {
  seconds,
  withAttempts,
  type CompletionRequest,
  type CompletionResponse,
  type LlmProvider,
} from './provider';

const API = 'https://generativelanguage.googleapis.com/v1beta';

const ResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional() })).optional() })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      thoughtsTokenCount: z.number().optional(),
    })
    .optional(),
  modelVersion: z.string().optional(),
});

/** The status word of a Gemini error body, such as UNAVAILABLE or RESOURCE_EXHAUSTED. */
async function errorStatus(res: Response): Promise<string | null> {
  const body = (await res.json().catch(() => null)) as { error?: { status?: unknown } } | null;
  const status = body?.error?.status;
  return typeof status === 'string' && /^[A-Z_]{3,40}$/.test(status) ? status : null;
}

/** Statuses worth trying the next model for (rate limit, overload, retired/unknown model). */
const RETRYABLE = new Set([404, 429, 500, 503]);

function stripFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
}

/**
 * Google Gemini (free tier) for the vision/DOM checks and personalization. Uses the REST API
 * directly (no extra SDK), asks for JSON matching the request's zod schema, validates it, and
 * falls back through the available Flash models when one is rate-limited or overloaded.
 */
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';
  private models: string[] | null = null;
  /** How the model list was obtained, told once with the first call's attempts. */
  private listing: string | null = null;

  constructor(
    private readonly apiKey: string,
    private readonly preferred: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** Flash models the key can call: newest full Flash first, Flash-Lite as fallback. */
  async modelIds(): Promise<string[]> {
    if (this.models) return this.models;
    let ids: string[] = [];
    const started = Date.now();
    let failure = 'no Flash model listed';
    try {
      const res = await this.fetchImpl(`${API}/models?pageSize=200`, {
        headers: { 'x-goog-api-key': this.apiKey },
        signal: AbortSignal.timeout(8_000),
      });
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
              !/(image|tts|audio|live|embedding|exp|preview)/i.test(n),
          )
          .sort(
            (a, b) =>
              Number(a.includes('lite')) - Number(b.includes('lite')) || version(b) - version(a),
          )
          .slice(0, 4);
      } else failure = `HTTP ${res.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.name : 'error';
    }
    const fallback = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
    this.models = [
      ...new Set([...(this.preferred ? [this.preferred] : []), ...(ids.length ? ids : fallback)]),
    ];
    this.listing = `models ${ids.length ? 'listed' : `not listed (${failure}), defaults`} in ${seconds(Date.now() - started)}: ${this.models.join(', ')}`;
    return this.models;
  }

  async complete<T extends z.ZodObject>(
    req: CompletionRequest<T>,
  ): Promise<CompletionResponse<z.infer<T>>> {
    const started = Date.now();
    const jsonSchema = JSON.stringify(z.toJSONSchema(req.schema));
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [
        {
          role: 'user',
          parts: [
            ...req.images.map((img) => ({
              inlineData: { mimeType: img.mediaType, data: img.data.toString('base64') },
            })),
            {
              text: `${req.user}\n\nRespond with a single JSON object that matches this JSON Schema exactly (no prose, no code fences):\n${jsonSchema}`,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: Math.max(req.maxTokens, 1024),
        temperature: 0.2,
      },
    };

    let lastError: Error | null = null;
    // What each model did, so a failed call shows whether it was slow, overloaded or refused.
    const models = await this.modelIds();
    const attempts = this.listing ? [this.listing] : [];
    this.listing = null;
    for (const model of models) {
      if (Date.now() - started > req.timeoutMs) break;
      // Each model gets at most 20 s (and never more than what is left), so a hung model falls
      // through to the next one instead of using the whole budget.
      const limit = Math.max(3_000, Math.min(20_000, req.timeoutMs - (Date.now() - started)));
      const at = Date.now();
      const took = () => `after ${seconds(Date.now() - at)} of ${seconds(limit)}`;
      let res: Response;
      try {
        res = await this.fetchImpl(`${API}/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(limit),
        });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        attempts.push(
          `${model} ${lastError.name === 'TimeoutError' ? 'timed out' : lastError.name} ${took()}`,
        );
        continue;
      }
      if (!res.ok) {
        lastError = new Error(`Gemini ${model}: HTTP ${res.status}`);
        const status = await errorStatus(res);
        attempts.push(`${model} HTTP ${res.status}${status ? ` ${status}` : ''} ${took()}`);
        if (RETRYABLE.has(res.status)) continue;
        throw withAttempts(lastError, 'gemini', attempts);
      }
      let json: unknown;
      try {
        json = await res.json();
      } catch (error) {
        const name = error instanceof Error ? error.name : 'error';
        attempts.push(`${model} answer ${name === 'TimeoutError' ? 'timed out' : name} ${took()}`);
        throw withAttempts(error, 'gemini', attempts);
      }
      const data = ResponseSchema.parse(json);
      const thinking = data.usageMetadata?.thoughtsTokenCount;
      attempts.push(
        `${model} answered ${took()}${thinking === undefined ? '' : `, ${thinking} thinking tokens`}`,
      );
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
      let parsed: { success: true; data: z.infer<T> } | { success: false } = { success: false };
      try {
        const r = req.schema.safeParse(JSON.parse(stripFences(text)));
        if (r.success) parsed = { success: true, data: r.data };
      } catch {
        /* invalid JSON: reported as rawText */
      }
      return {
        output: parsed.success ? parsed.data : null,
        rawText: parsed.success ? null : text.slice(0, 4_000),
        usage: {
          inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
        },
        model: data.modelVersion ?? model,
        latencyMs: Date.now() - started,
        attempts: attempts.join('; '),
      };
    }
    throw withAttempts(lastError ?? new Error('Gemini: no model available'), 'gemini', attempts);
  }
}
