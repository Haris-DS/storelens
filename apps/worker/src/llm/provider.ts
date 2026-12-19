import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { Usage } from './pricing';

export interface LlmImage {
  data: Buffer;
  mediaType: 'image/webp' | 'image/png' | 'image/jpeg';
}

export interface CompletionRequest<T extends z.ZodObject> {
  model: string;
  system: string;
  user: string;
  images: LlmImage[];
  schema: T;
  maxTokens: number;
  timeoutMs: number;
  effort?: 'low' | 'medium' | 'high';
}

export interface CompletionResponse<T> {
  /** Parsed and schema-validated output, or null when the model's output did not validate. */
  output: T | null;
  /** Raw text when validation failed (for the retry prompt / logs). */
  rawText: string | null;
  usage: Usage;
  model: string;
  latencyMs: number;
  /** How the provider reached this answer, such as the models it tried and their times (logs only). */
  attempts?: string;
}

/** Seconds with one decimal, for attempt notes: "20.0s". */
export const seconds = (ms: number): string => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

/**
 * A provider error that keeps the original error's name and message and adds what each attempt
 * did, so a timeout or an overload can be told apart afterwards.
 */
export function withAttempts(error: unknown, provider: string, attempts: string[]): Error {
  const e = error instanceof Error ? error : new Error(String(error));
  if (attempts.length === 0) return e;
  const out = new Error(`${e.message} [${provider}: ${attempts.join('; ')}]`, { cause: e });
  out.name = e.name;
  return out;
}

export interface LlmProvider {
  readonly name: string;
  complete<T extends z.ZodObject>(
    req: CompletionRequest<T>,
  ): Promise<CompletionResponse<z.infer<T>>>;
}

/** Anthropic Messages API with structured output (zod schema enforced server-side). */
export class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic';
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 1 });
  }

  async complete<T extends z.ZodObject>(
    req: CompletionRequest<T>,
  ): Promise<CompletionResponse<z.infer<T>>> {
    const started = Date.now();
    const content: Anthropic.Messages.ContentBlockParam[] = [
      ...req.images.map((img): Anthropic.Messages.ImageBlockParam => ({
        type: 'image',
        source: { type: 'base64', media_type: img.mediaType, data: img.data.toString('base64') },
      })),
      { type: 'text', text: req.user },
    ];

    const message = await this.client.messages.parse(
      {
        model: req.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: [{ role: 'user', content }],
        output_config: { format: zodOutputFormat(req.schema), effort: req.effort ?? 'low' },
      },
      { timeout: req.timeoutMs },
    );

    const text =
      message.content.find(
        (b): b is Anthropic.Messages.TextBlock & { parsed_output: unknown } => b.type === 'text',
      )?.text ?? null;
    const parsed = req.schema.safeParse(message.parsed_output);
    return {
      output: parsed.success ? parsed.data : null,
      rawText: parsed.success ? null : text,
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadInputTokens: message.usage.cache_read_input_tokens ?? 0,
        cacheCreationInputTokens: message.usage.cache_creation_input_tokens ?? 0,
      },
      model: message.model,
      latencyMs: Date.now() - started,
    };
  }
}

/**
 * Mock provider for tests and LLM_PROVIDER=mock. Without scripted responses every call
 * returns `output: null` ("unavailable"), which the client turns into not_detectable.
 */
export class MockProvider implements LlmProvider {
  readonly name = 'mock';
  readonly calls: Array<CompletionRequest<z.ZodObject>> = [];
  private readonly queue: unknown[] = [];

  /**
   * @param simulateUsage report synthetic token usage (1000 input + 1000 per image, 200 output)
   *   so cost accounting can be tested. Off by default: LLM_PROVIDER=mock must never book cost.
   */
  constructor(private readonly simulateUsage = false) {}

  /** Queue raw outputs (validated against the request schema when consumed). */
  respondWith(...outputs: unknown[]): void {
    this.queue.push(...outputs);
  }

  async complete<T extends z.ZodObject>(
    req: CompletionRequest<T>,
  ): Promise<CompletionResponse<z.infer<T>>> {
    this.calls.push(req as unknown as CompletionRequest<z.ZodObject>);
    const next = this.queue.length > 0 ? this.queue.shift() : undefined;
    const parsed = next === undefined ? null : req.schema.safeParse(next);
    return {
      output: parsed?.success ? parsed.data : null,
      rawText: parsed && !parsed.success ? JSON.stringify(next) : null,
      usage: this.simulateUsage
        ? { inputTokens: 1000 + req.images.length * 1000, outputTokens: 200 }
        : { inputTokens: 0, outputTokens: 0 },
      model: req.model,
      latencyMs: 1,
    };
  }
}
