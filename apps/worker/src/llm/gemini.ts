import { z } from 'zod';
import type { CompletionRequest, CompletionResponse, LlmProvider } from './provider';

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
    })
    .optional(),
  modelVersion: z.string().optional(),
});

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

  constructor(
    private readonly apiKey: string,
    private readonly preferred: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** Flash models the key can call: newest full Flash first, Flash-Lite as fallback. */
  async modelIds(): Promise<string[]> {
    if (this.models) return this.models;
    let ids: string[] = [];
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
      }
    } catch {
      /* fall back to the defaults below */
    }
    const fallback = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
    this.models = [
      ...new Set([...(this.preferred ? [this.preferred] : []), ...(ids.length ? ids : fallback)]),
    ];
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
    for (const model of await this.modelIds()) {
      if (Date.now() - started > req.timeoutMs) break;
      let res: Response;
      try {
        res = await this.fetchImpl(`${API}/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify(body),
          // Each model gets at most 20 s (and never more than what is left), so a hung model
          // falls through to the next one instead of using the whole budget.
          signal: AbortSignal.timeout(
            Math.max(3_000, Math.min(20_000, req.timeoutMs - (Date.now() - started))),
          ),
        });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        continue;
      }
      if (!res.ok) {
        lastError = new Error(`Gemini ${model}: HTTP ${res.status}`);
        if (RETRYABLE.has(res.status)) continue;
        throw lastError;
      }
      const data = ResponseSchema.parse(await res.json());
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
      };
    }
    throw lastError ?? new Error('Gemini: no model available');
  }
}
