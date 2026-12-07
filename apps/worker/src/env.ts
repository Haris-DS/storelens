import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

// Single .env at the repository root (also fine when absent: production uses real env vars).
loadEnv({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const booleanish = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
    NEXT_PUBLIC_APP_URL: z.url().default('http://localhost:3000'),

    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
    /** Health endpoint port (Railway/Fly health checks). */
    PORT: z.coerce.number().int().positive().default(8080),
    /**
     * On-demand hosting (GitHub Actions, ADR-014): exit once the job queues have been empty for
     * this long. Unset = run forever (normal always-on or sleep-on-idle hosts).
     */
    WORKER_EXIT_WHEN_IDLE_MS: z.coerce.number().int().min(5_000).optional(),
    /** On-demand hosting: stop taking new jobs after this long and exit once in-flight jobs end. */
    WORKER_MAX_RUNTIME_MS: z.coerce.number().int().min(60_000).optional(),

    /** `free`: every free provider with a key, in order Gemini > OpenRouter > Groq. */
    LLM_PROVIDER: z.enum(['anthropic', 'gemini', 'free', 'mock']).default('anthropic'),
    /** Groq (free tier, fast text models). Text-only unless GROQ_VISION=true. */
    GROQ_API_KEY: z.string().optional(),
    GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
    GROQ_VISION: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** OpenRouter (free models; the default router accepts images). */
    OPENROUTER_API_KEY: z.string().optional(),
    OPENROUTER_MODEL: z.string().default('openrouter/free'),
    /** Google AI Studio key for LLM_PROVIDER=gemini (free tier). */
    GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
    /** Optional Gemini model to try first (otherwise discovered from the key's model list). */
    GEMINI_MODEL: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
    ANTHROPIC_FAST_MODEL: z.string().default('claude-haiku-5-5'),
    LLM_MAX_COST_CENTS_PER_AUDIT: z.coerce.number().min(0).default(10),

    PAGESPEED_API_KEY: z.string().optional(),

    STORAGE_DRIVER: z.enum(['s3', 'local']).default('s3'),
    STORAGE_BUCKET_URL: z.string().optional(),
    STORAGE_BUCKET: z.string().default('audit-assets'),
    STORAGE_REGION: z.string().default('us-east-1'),
    STORAGE_ACCESS_KEY: z.string().optional(),
    STORAGE_SECRET_KEY: z.string().optional(),
    STORAGE_PUBLIC_URL: z.string().optional(),
    /** For STORAGE_DRIVER=local: directory to write files to. */
    STORAGE_LOCAL_DIR: z.string().default('.storage'),

    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default('StoreLens <reports@example.com>'),
    ADMIN_NOTIFY_EMAIL: z.string().optional(),

    CRAWLER_USER_AGENT: z
      .string()
      .default(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 StoreLensBot/1.0 (+http://localhost:3000/bot)',
      ),
    /**
     * Chromium's own sandbox for the audit and PDF browsers. Keep it on; the worker workflow
     * sets false (with a warning) only when the runner cannot provide a sandbox.
     */
    BROWSER_SANDBOX: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    /** Allow auditing private/loopback hosts — ONLY for local E2E against a fixture store. */
    ALLOW_PRIVATE_TARGETS: booleanish,
    /**
     * Test-only DNS overrides, e.g. "fixture-store.com=127.0.0.1,other.test=127.0.0.1".
     * Ignored unless ALLOW_PRIVATE_TARGETS is enabled.
     */
    E2E_DNS_OVERRIDE: z.string().optional(),

    SENTRY_DSN: z.string().optional(),

    /**
     * Daily retention clean-up: `report` counts what is due for deletion and deletes nothing;
     * `delete` deletes it. Stays `report` until the owner approves deletion (no backups yet).
     */
    RETENTION_MODE: z.enum(['report', 'delete']).default('report'),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === 'anthropic' && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['ANTHROPIC_API_KEY'],
        message: 'required when LLM_PROVIDER=anthropic',
      });
    }
    if (
      env.LLM_PROVIDER === 'free' &&
      !env.GOOGLE_GENERATIVE_AI_API_KEY &&
      !env.OPENROUTER_API_KEY &&
      !env.GROQ_API_KEY
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['LLM_PROVIDER'],
        message:
          'free needs at least one of GOOGLE_GENERATIVE_AI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY',
      });
    }
    if (env.LLM_PROVIDER === 'gemini' && !env.GOOGLE_GENERATIVE_AI_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_GENERATIVE_AI_API_KEY'],
        message: 'required when LLM_PROVIDER=gemini',
      });
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of [
        'STORAGE_BUCKET_URL',
        'STORAGE_ACCESS_KEY',
        'STORAGE_SECRET_KEY',
        'STORAGE_PUBLIC_URL',
      ] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'required when STORAGE_DRIVER=s3' });
      }
    }
    if (env.NODE_ENV === 'production' && env.ALLOW_PRIVATE_TARGETS) {
      ctx.addIssue({
        code: 'custom',
        path: ['ALLOW_PRIVATE_TARGETS'],
        message: 'must not be enabled in production',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/** Validated environment. Throws a readable error listing every missing/invalid variable. */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid worker environment:\n${lines.join('\n')}`);
  }
  cached = parsed.data;
  return cached;
}

/** Parse E2E_DNS_OVERRIDE into a lookup function (only when private targets are allowed). */
export function dnsOverrideLookup(env: Env): ((hostname: string) => Promise<string[]>) | undefined {
  if (!env.ALLOW_PRIVATE_TARGETS || !env.E2E_DNS_OVERRIDE) return undefined;
  const map = new Map<string, string>();
  for (const pair of env.E2E_DNS_OVERRIDE.split(',')) {
    const [host, ip] = pair.split('=').map((s) => s.trim().toLowerCase());
    if (host && ip) map.set(host, ip);
  }
  if (map.size === 0) return undefined;
  return async (hostname) => {
    const hit = map.get(hostname.toLowerCase());
    if (hit) return [hit];
    const { default: dns } = await import('node:dns');
    const results = await dns.promises.lookup(hostname, { all: true, verbatim: true });
    return results.map((r) => r.address);
  };
}

/** Test helper: reset the cache after mutating process.env. */
export function resetEnvCache(): void {
  cached = undefined;
}
