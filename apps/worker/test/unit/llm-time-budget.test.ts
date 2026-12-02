import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import pino from 'pino';
import { LlmClient } from '../../src/llm/client';
import type { LlmProvider } from '../../src/llm/provider';

const schema = z.object({ verdict: z.enum(['pass', 'fail']) });
const call = (checkId: string) => ({
  promptName: 'test',
  promptVersion: 1,
  system: 's',
  user: `u-${checkId}`,
  images: [],
  schema,
  model: 'gemini-test',
  maxTokens: 100,
  checkId,
});

/** A provider that answers after `delayMs`, or gives up when the request's timeout fires. */
function slowProvider(delayMs: number, seen: number[]): LlmProvider {
  return {
    name: 'slow',
    async complete(req) {
      seen.push(req.timeoutMs);
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, delayMs);
        setTimeout(() => {
          clearTimeout(t);
          reject(new Error('timeout'));
        }, req.timeoutMs);
      });
      return {
        output: { verdict: 'pass' } as never,
        rawText: null,
        usage: { inputTokens: 1, outputTokens: 1 },
        model: 'gemini-test',
        latencyMs: delayMs,
      };
    },
  };
}

const log = pino({ level: 'silent' });

describe('AI time budget', () => {
  it('caps each call by the time left before the deadline', async () => {
    const seen: number[] = [];
    const client = new LlmClient({
      provider: slowProvider(10, seen),
      auditId: 'a',
      maxCostCents: 100,
      log,
      deadline: Date.now() + 9_000,
    });
    const res = await client.callStructured(call('c1'));
    expect(res.ok).toBe(true);
    expect(seen[0]).toBeLessThanOrEqual(9_000);
  });

  it('skips calls once too little time is left, instead of failing the audit', async () => {
    const seen: number[] = [];
    const client = new LlmClient({
      provider: slowProvider(10, seen),
      auditId: 'a',
      maxCostCents: 100,
      log,
      deadline: Date.now() + 2_000,
    });
    const res = await client.callStructured(call('c2'));
    expect(res).toMatchObject({ ok: false, reason: 'time_budget' });
    expect(seen).toHaveLength(0);
  });

  it('never lets a single call run longer than 25 s', async () => {
    const seen: number[] = [];
    const client = new LlmClient({
      provider: slowProvider(10, seen),
      auditId: 'a',
      maxCostCents: 100,
      log,
    });
    await client.callStructured({ ...call('c3'), timeoutMs: 60_000 });
    expect(seen[0]).toBe(25_000);
  });
});
