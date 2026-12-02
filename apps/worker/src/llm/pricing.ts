/**
 * Claude API list prices in USD per million tokens (docs.claude.com, 2026-10-30; ADR-008).
 * Unknown models fall back to Sonnet pricing so costs are never under-reported.
 */
interface Price {
  input: number;
  output: number;
  /** Fraction of the input price charged for prompt-cache reads. */
  cacheReadFactor: number;
}

const PRICES: Record<string, Price> = {
  'claude-fable-5-1': { input: 10, output: 50, cacheReadFactor: 0.025 },
  'claude-opus-5-5': { input: 4, output: 20, cacheReadFactor: 0.05 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheReadFactor: 0.05 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheReadFactor: 0.1 },
};

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
}

/** Cost in US cents, rounded to 4 decimals. */
export function costCents(model: string, usage: Usage): number {
  // Gemini runs on Google's free tier (rate-limited, no charge). If the key is ever moved to a
  // paid tier, add its prices here.
  if (model.startsWith('gemini') || model.startsWith('groq/') || model.startsWith('openrouter/'))
    return 0;
  const price = PRICES[model] ?? PRICES['claude-sonnet-5-5'];
  if (!price) return 0;
  const cached = usage.cacheReadInputTokens ?? 0;
  const created = usage.cacheCreationInputTokens ?? 0;
  const regularInput = Math.max(0, usage.inputTokens);
  const usd =
    (regularInput * price.input +
      cached * price.input * price.cacheReadFactor +
      created * price.input * 1.25 +
      usage.outputTokens * price.output) /
    1_000_000;
  return Math.round(usd * 100 * 10_000) / 10_000;
}

/** Rough image token estimate: (width × height) / 750 (Anthropic guidance). */
export function estimateImageTokens(width: number, height: number): number {
  return Math.ceil((width * height) / 750);
}
