import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FallbackProvider, OpenAiCompatibleProvider } from '../../src/llm/openai-compat';
import { costCents } from '../../src/llm/pricing';
import type { LlmProvider } from '../../src/llm/provider';

const schema = z.object({ verdict: z.enum(['pass', 'fail']) });
const base = {
  model: 'x',
  system: 's',
  user: 'u',
  schema,
  maxTokens: 200,
  timeoutMs: 10_000,
};

function provider(
  name: 'groq' | 'openrouter',
  vision: boolean,
  reply: () => Response,
  calls: string[] = [],
) {
  return new OpenAiCompatibleProvider({
    name,
    baseUrl: `https://${name}.test/v1`,
    apiKey: 'k',
    model: `${name}-model`,
    vision,
    fetchImpl: (async (url: string | URL | Request) => {
      calls.push(String(url));
      return reply();
    }) as typeof fetch,
  });
}
const ok = (content: string) =>
  Response.json({
    model: 'm',
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  });

describe('OpenAI-compatible free providers', () => {
  it('validates the JSON answer and prefixes the model for free-tier accounting', async () => {
    const res = await provider('groq', false, () => ok('{"verdict":"pass"}')).complete({
      ...base,
      images: [],
    });
    expect(res.output).toEqual({ verdict: 'pass' });
    expect(res.model).toBe('groq/m');
    expect(costCents(res.model, { inputTokens: 1e6, outputTokens: 1e6 })).toBe(0);
  });

  it('refuses images on a text-only model', async () => {
    await expect(
      provider('groq', false, () => ok('{}')).complete({
        ...base,
        images: [{ data: Buffer.from('x'), mediaType: 'image/png' }],
      }),
    ).rejects.toThrow(/does not accept images/);
  });
});

describe('FallbackProvider', () => {
  const img = [{ data: Buffer.from('x'), mediaType: 'image/png' as const }];

  it('moves to the next provider when one is rate-limited', async () => {
    const calls: string[] = [];
    const chain = new FallbackProvider([
      provider('openrouter', true, () => new Response('busy', { status: 429 }), calls),
      provider('groq', false, () => ok('{"verdict":"fail"}'), calls),
    ]);
    const res = await chain.complete({ ...base, images: [] });
    expect(res.output?.verdict).toBe('fail');
    expect(calls).toHaveLength(2);
  });

  it('skips text-only providers for vision requests', async () => {
    const calls: string[] = [];
    const chain = new FallbackProvider([
      provider('groq', false, () => ok('{"verdict":"pass"}'), calls),
      provider('openrouter', true, () => ok('{"verdict":"fail"}'), calls),
    ]);
    const res = await chain.complete({ ...base, images: img });
    expect(res.output?.verdict).toBe('fail');
    expect(calls).toEqual(['https://openrouter.test/v1/chat/completions']);
  });

  it('throws when every provider fails (the check then reads "not verifiable")', async () => {
    const failing: LlmProvider = {
      name: 'x',
      complete: async () => {
        throw new Error('down');
      },
    };
    await expect(new FallbackProvider([failing]).complete({ ...base, images: [] })).rejects.toThrow(
      'down',
    );
  });

  it("keeps every provider's reason when all of them fail", async () => {
    const timeout: LlmProvider = {
      name: 'gemini',
      complete: async () => {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      },
    };
    const chain = new FallbackProvider([
      timeout,
      provider('groq', false, () => new Response('busy', { status: 429 })),
    ]);
    const error = await chain.complete({ ...base, images: [] }).catch((e) => e);
    expect(error.message).toBe(
      'gemini: The operation was aborted due to timeout | groq: groq groq-model: HTTP 429',
    );
    expect(error.name).toBe('Error');
  });
});
