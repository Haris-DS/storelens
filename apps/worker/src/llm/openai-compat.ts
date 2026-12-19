import { z } from 'zod';
import type { CompletionRequest, CompletionResponse, LlmProvider } from './provider';

const ChatResponse = z.object({
  model: z.string().optional(),
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable().optional() }) }))
    .optional(),
  usage: z
    .object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() })
    .optional(),
});

export interface OpenAiCompatibleOptions {
  /** Provider label, also used as the model prefix for cost accounting (e.g. "groq"). */
  name: 'groq' | 'openrouter';
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Whether the model accepts images; text-only providers refuse vision requests. */
  vision: boolean;
  extraHeaders?: Record<string, string>;
  fetchImpl?: typeof fetch;
}

function stripFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
}

/**
 * Free OpenAI-compatible chat APIs (Groq, OpenRouter's free models). Asks for a JSON object
 * matching the request's zod schema and validates it; images are sent as data URLs when the
 * model supports vision. Throws on HTTP errors so a fallback chain can try the next provider.
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name: string;

  constructor(private readonly o: OpenAiCompatibleOptions) {
    this.name = o.name;
  }

  get supportsImages(): boolean {
    return this.o.vision;
  }

  async complete<T extends z.ZodObject>(
    req: CompletionRequest<T>,
  ): Promise<CompletionResponse<z.infer<T>>> {
    if (req.images.length > 0 && !this.o.vision) {
      throw new Error(`${this.o.name}: model ${this.o.model} does not accept images`);
    }
    const started = Date.now();
    const schema = JSON.stringify(z.toJSONSchema(req.schema));
    const text = `${req.user}\n\nRespond with a single JSON object that matches this JSON Schema exactly (no prose, no code fences):\n${schema}`;
    const content =
      req.images.length > 0
        ? [
            ...req.images.map((img) => ({
              type: 'image_url',
              image_url: { url: `data:${img.mediaType};base64,${img.data.toString('base64')}` },
            })),
            { type: 'text', text },
          ]
        : text;
    const res = await (this.o.fetchImpl ?? fetch)(`${this.o.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.o.apiKey}`,
        ...this.o.extraHeaders,
      },
      body: JSON.stringify({
        model: this.o.model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content },
        ],
        response_format: { type: 'json_object' },
        max_tokens: Math.max(req.maxTokens, 1024),
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(req.timeoutMs),
    });
    if (!res.ok) throw new Error(`${this.o.name} ${this.o.model}: HTTP ${res.status}`);
    const data = ChatResponse.parse(await res.json());
    const raw = data.choices?.[0]?.message.content ?? '';
    let output: z.infer<T> | null = null;
    try {
      const r = req.schema.safeParse(JSON.parse(stripFences(raw)));
      if (r.success) output = r.data;
    } catch {
      /* invalid JSON: reported as rawText */
    }
    return {
      output,
      rawText: output ? null : raw.slice(0, 4_000),
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
      },
      // Prefixed so cost accounting knows it is a free-tier provider.
      model: `${this.o.name}/${data.model ?? this.o.model}`,
      latencyMs: Date.now() - started,
    };
  }
}

/**
 * Tries each provider in order until one answers: the free tiers rate-limit independently,
 * so a busy Gemini falls back to OpenRouter's free models, and text-only requests can use Groq.
 * Providers that cannot take images are skipped for vision requests.
 */
export class FallbackProvider implements LlmProvider {
  readonly name: string;

  constructor(private readonly providers: Array<LlmProvider & { supportsImages?: boolean }>) {
    this.name = providers.map((p) => p.name).join('>');
  }

  async complete<T extends z.ZodObject>(
    req: CompletionRequest<T>,
  ): Promise<CompletionResponse<z.infer<T>>> {
    const failures: Array<{ name: string; error: Error }> = [];
    for (const p of this.providers) {
      if (req.images.length > 0 && p.supportsImages === false) continue;
      try {
        return await p.complete(req);
      } catch (error) {
        failures.push({
          name: p.name,
          error: error instanceof Error ? error : new Error(String(error)),
        });
      }
    }
    const last = failures.at(-1)?.error;
    if (!last) throw new Error('No AI provider could answer');
    if (failures.length === 1) throw last;
    // Every provider's reason, not only the last one's.
    const all = new Error(failures.map((f) => `${f.name}: ${f.error.message}`).join(' | '), {
      cause: last,
    });
    all.name = last.name;
    throw all;
  }
}
