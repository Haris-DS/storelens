import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { GeminiProvider } from '../../src/llm/gemini';
import { costCents } from '../../src/llm/pricing';

const schema = z.object({ verdict: z.enum(['pass', 'fail']), reason: z.string() });
const req = {
  model: 'ignored',
  system: 'You are a CRO auditor.',
  user: 'Judge the hero.',
  images: [{ data: Buffer.from('img'), mediaType: 'image/webp' as const }],
  schema,
  maxTokens: 300,
  timeoutMs: 20_000,
};

function fakeFetch(handlers: Array<(url: string, init?: RequestInit) => Response>) {
  const calls: Array<{ url: string; body?: unknown }> = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const h = handlers.shift();
    if (!h) throw new Error('unexpected call ' + url);
    return h(url, init);
  }) as typeof fetch;
  return { impl, calls };
}

const modelsList = () =>
  Response.json({
    models: [
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-flash-image', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] },
    ],
  });
const answer = (text: string) =>
  Response.json({
    candidates: [{ content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 40 },
    modelVersion: 'gemini-3.8-flash',
  });

describe('GeminiProvider', () => {
  it('discovers Flash models (full Flash first, no image/embedding models)', async () => {
    const { impl } = fakeFetch([modelsList]);
    expect(await new GeminiProvider('k', undefined, impl).modelIds()).toEqual([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ]);
  });

  it('sends the screenshot and schema, and validates the JSON answer', async () => {
    const { impl, calls } = fakeFetch([
      modelsList,
      () => answer('```json\n{"verdict":"fail","reason":"No clear headline"}\n```'),
    ]);
    const res = await new GeminiProvider('k', undefined, impl).complete(req);
    expect(res.output).toEqual({ verdict: 'fail', reason: 'No clear headline' });
    expect(res.usage.inputTokens).toBe(1200);
    const body = calls[1]?.body as { contents: Array<{ parts: Array<Record<string, unknown>> }> };
    expect(body.contents[0]?.parts[0]).toHaveProperty('inlineData');
    expect(JSON.stringify(body)).toContain('verdict');
    expect(JSON.stringify(body)).toContain('JSON Schema');
  });

  it('falls back to the next model when one is rate-limited', async () => {
    const { impl, calls } = fakeFetch([
      modelsList,
      () => new Response('quota', { status: 429 }),
      () => answer('{"verdict":"pass","reason":"ok"}'),
    ]);
    const res = await new GeminiProvider('k', undefined, impl).complete(req);
    expect(res.output?.verdict).toBe('pass');
    expect(calls[2]?.url).toContain('gemini-3.5-flash-lite');
  });

  it('returns null output (not an exception) when the answer does not match the schema', async () => {
    const { impl } = fakeFetch([modelsList, () => answer('{"verdict":"maybe"}')]);
    const res = await new GeminiProvider('k', undefined, impl).complete(req);
    expect(res.output).toBeNull();
    expect(res.rawText).toContain('maybe');
  });

  it('books no cost on the free tier', () => {
    expect(costCents('gemini-3.8-flash', { inputTokens: 1e6, outputTokens: 1e6 })).toBe(0);
  });
});
