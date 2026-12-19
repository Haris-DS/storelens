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

  it('says what each model did when every model fails', async () => {
    // The first model is overloaded, the second runs out of time: the error keeps the timeout's
    // name and message, and adds each attempt so a later reader can tell the two apart.
    const { impl } = fakeFetch([
      modelsList,
      () =>
        Response.json(
          { error: { code: 503, status: 'UNAVAILABLE', message: 'overloaded' } },
          { status: 503 },
        ),
      () => {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      },
    ]);
    const error = await new GeminiProvider('k', undefined, impl).complete(req).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('TimeoutError');
    expect(error.message).toMatch(
      /^The operation was aborted due to timeout \[gemini: models listed in \d+\.\ds: gemini-3\.8-flash, gemini-3\.5-flash-lite; gemini-3\.8-flash HTTP 503 UNAVAILABLE after \d+\.\ds of 20\.0s; gemini-3\.5-flash-lite timed out after \d+\.\ds of \d+\.\ds\]$/,
    );
  });

  it('says when the model list could not be read and the defaults were used', async () => {
    const { impl } = fakeFetch([
      () => new Response('nope', { status: 403 }),
      () => new Response('bad key', { status: 400 }),
    ]);
    const error = await new GeminiProvider('k', undefined, impl).complete(req).catch((e) => e);
    expect(error.message).toContain('Gemini gemini-flash-latest: HTTP 400 [gemini: ');
    expect(error.message).toContain('models not listed (HTTP 403), defaults in ');
    expect(error.message).toMatch(/gemini-flash-latest HTTP 400 after \d+\.\ds of 20\.0s\]$/);
  });

  it('reports the attempts and thinking tokens of an answered call, and lists models once', async () => {
    const { impl } = fakeFetch([
      modelsList,
      () => new Response('quota', { status: 429 }),
      () =>
        Response.json({
          candidates: [{ content: { parts: [{ text: '{"verdict":"pass","reason":"ok"}' }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 812 },
        }),
      () => answer('{"verdict":"fail","reason":"again"}'),
    ]);
    const gemini = new GeminiProvider('k', undefined, impl);
    const first = await gemini.complete(req);
    expect(first.attempts).toMatch(
      /^models listed in \d+\.\ds: gemini-3\.8-flash, gemini-3\.5-flash-lite; gemini-3\.8-flash HTTP 429 after \d+\.\ds of 20\.0s; gemini-3\.5-flash-lite answered after \d+\.\ds of \d+\.\ds, 812 thinking tokens$/,
    );
    const second = await gemini.complete(req);
    expect(second.attempts).toMatch(/^gemini-3\.8-flash answered after \d+\.\ds of 20\.0s$/);
  });

  it('books no cost on the free tier', () => {
    expect(costCents('gemini-3.8-flash', { inputTokens: 1e6, outputTokens: 1e6 })).toBe(0);
  });
});
