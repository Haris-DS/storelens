import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LlmClient } from '../../src/llm/client.js';
import { costCents } from '../../src/llm/pricing.js';
import { MockProvider } from '../../src/llm/provider.js';
import { loadPrompt } from '../../src/llm/prompts.js';

const log = pino({ level: 'silent' });
const schema = z.object({ status: z.enum(['pass', 'fail']), note: z.string() });

function call(overrides: Partial<Parameters<LlmClient['callStructured']>[0]> = {}) {
  return {
    promptName: 'test',
    promptVersion: 1,
    system: 'sys',
    user: 'judge this',
    images: [],
    schema,
    model: 'claude-sonnet-5-5',
    maxTokens: 100,
    checkId: 't.check',
    ...overrides,
  };
}

describe('pricing', () => {
  it('computes cents from list prices', () => {
    // 10k input + 1k output on Sonnet 5.5: $0.02 + $0.01 = 3¢
    expect(
      costCents('claude-sonnet-5-5', { inputTokens: 10_000, outputTokens: 1_000 }),
    ).toBeCloseTo(3, 4);
    // Haiku: 6k in + 2k out = $0.0006 + $0.001 = 0.16¢
    expect(costCents('claude-haiku-5-5', { inputTokens: 6_000, outputTokens: 2_000 })).toBeCloseTo(
      0.16,
      4,
    );
    // Unknown model → Sonnet pricing (never under-report).
    expect(costCents('claude-unknown', { inputTokens: 10_000, outputTokens: 1_000 })).toBeCloseTo(
      3,
      4,
    );
  });
});

describe('prompts', () => {
  it('loads versioned prompt files containing the PRD §7 rules', () => {
    const system = loadPrompt('system', 1);
    expect(system).toMatch(/not_detectable/);
    expect(system).toMatch(/Never invent/i);
    expect(() => loadPrompt('system', 99)).toThrow();
  });
});

describe('LlmClient', () => {
  it('returns validated output and accounts cost', async () => {
    const provider = new MockProvider();
    provider.respondWith({ status: 'pass', note: 'ok' });
    const client = new LlmClient({ provider, auditId: 'a', maxCostCents: 10, log });
    const res = await client.callStructured(call());
    expect(res).toMatchObject({ ok: true, output: { status: 'pass', note: 'ok' }, cached: false });
    expect(client.costCents).toBeGreaterThan(0);
  });

  it('retries once on invalid output with the error appended, then gives up', async () => {
    const provider = new MockProvider();
    provider.respondWith({ status: 'maybe' }, { status: 'fail', note: 'second try' });
    const client = new LlmClient({ provider, auditId: 'a', maxCostCents: 10, log });
    const res = await client.callStructured(call());
    expect(res).toMatchObject({ ok: true, output: { status: 'fail', note: 'second try' } });
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1]?.user).toContain('did not match the required JSON schema');

    const bad = new MockProvider();
    bad.respondWith({ nope: 1 }, { nope: 2 });
    const client2 = new LlmClient({ provider: bad, auditId: 'a', maxCostCents: 10, log });
    expect(await client2.callStructured(call())).toMatchObject({
      ok: false,
      reason: 'invalid_output',
    });
    expect(bad.calls).toHaveLength(2);
  });

  it('serves repeated identical calls from the cache', async () => {
    const provider = new MockProvider();
    provider.respondWith({ status: 'pass', note: 'cached' });
    const client = new LlmClient({ provider, auditId: 'a', maxCostCents: 10, log });
    await client.callStructured(call());
    const second = await client.callStructured(call());
    expect(second).toMatchObject({ ok: true, cached: true, costCents: 0 });
    expect(provider.calls).toHaveLength(1);
    // Different content → new call.
    provider.respondWith({ status: 'pass', note: 'other' });
    await client.callStructured(call({ user: 'judge that' }));
    expect(provider.calls).toHaveLength(2);
  });

  it('stops calling once the per-audit cost cap is reached', async () => {
    const provider = new MockProvider();
    provider.respondWith({ status: 'pass', note: '1' }, { status: 'pass', note: '2' });
    // Mock usage: 1000 in / 200 out on Sonnet = 0.4¢ per call → a 0.3¢ cap allows exactly one call
    // (the cap is checked before each call, so the first always runs).
    const client = new LlmClient({ provider, auditId: 'a', maxCostCents: 0.3, log });
    expect((await client.callStructured(call({ user: 'one' }))).ok).toBe(true);
    expect(await client.callStructured(call({ user: 'two' }))).toMatchObject({
      ok: false,
      reason: 'cost_cap',
    });
    expect(provider.calls).toHaveLength(1);
  });

  it('reports unavailable (mock without responses) and provider errors without throwing', async () => {
    const client = new LlmClient({
      provider: new MockProvider(),
      auditId: 'a',
      maxCostCents: 10,
      log,
    });
    expect(await client.callStructured(call())).toMatchObject({ ok: false, reason: 'unavailable' });

    const failing = new MockProvider();
    failing.complete = async () => {
      throw new Error('503 overloaded');
    };
    const client2 = new LlmClient({ provider: failing, auditId: 'a', maxCostCents: 10, log });
    expect(await client2.callStructured(call())).toMatchObject({
      ok: false,
      reason: 'provider_error',
      detail: 'Error: 503 overloaded',
    });
  });
});
