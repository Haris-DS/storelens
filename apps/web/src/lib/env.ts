import 'server-only';
import { z } from 'zod';

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_APP_URL: z.url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /**
   * Optional: health URL of the worker. On free hosting the worker is suspended when idle, so the
   * web app pings it whenever it enqueues a job (ADR-013). Unset = no-op.
   */
  WORKER_WAKE_URL: z.url().optional(),
  /**
   * Optional: run the worker on demand as a GitHub Actions job (ADR-014). When both are set, the
   * web app dispatches `.github/workflows/worker.yml` whenever it enqueues a job. The token must
   * be a fine-grained PAT limited to this repository with "Actions: read and write" only.
   */
  WORKER_DISPATCH_REPO: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/, 'owner/name')
    .optional(),
  WORKER_DISPATCH_TOKEN: z.string().min(20).optional(),
  AUTH_SECRET: z
    .string()
    .min(16, 'AUTH_SECRET must be at least 16 characters (openssl rand -base64 32)'),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  ADMIN_EMAILS: z.string().optional(),
  /** Platform owners. Unset = everyone in ADMIN_EMAILS is a super admin. */
  SUPER_ADMIN_EMAILS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('StoreLens <reports@example.com>'),
  ADMIN_NOTIFY_EMAIL: z.string().optional(),
  STORAGE_PUBLIC_URL: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  /** Stripe (card payments). Unset = plans are requested and activated by an admin instead. */
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Shopify app (Partner dashboard → App → Client credentials). Unset = connection disabled. */
  SHOPIFY_API_KEY: z.string().optional(),
  SHOPIFY_API_SECRET: z.string().optional(),
  /** Read-only scopes requested at install. */
  SHOPIFY_SCOPES: z.string().default('read_orders,read_products,read_themes,write_script_tags'),
  SHOPIFY_API_VERSION: z.string().default('2025-10'),
  /** Encryption key for stored access tokens (defaults to AUTH_SECRET). */
  SHOPIFY_TOKEN_KEY: z.string().optional(),
  /**
   * AI assistants. Provider order: AI_PROVIDER if set, else the first configured of
   * google (Gemini — free tier) → groq (free tier) → anthropic (Claude).
   */
  AI_PROVIDER: z.enum(['google', 'groq', 'anthropic']).optional(),
  AI_MODEL: z.string().optional(),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_FAST_MODEL: z.string().default('claude-haiku-5-5'),
  /**
   * Free tiers may use prompts to improve the provider's products, so private store data
   * (Shopify revenue/orders) is only sent to the model when this is true or the provider is
   * Anthropic (paid API, no training on API data).
   */
  AI_ALLOW_PRIVATE_DATA: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cached: ServerEnv | undefined;

/** Validated server environment (never import from client components). */
export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = ServerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid web environment:\n${lines.join('\n')}`);
  }
  cached = parsed.data;
  return cached;
}

const emailSet = (v: string | undefined) =>
  new Set(
    (v ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

export function adminEmails(): Set<string> {
  return emailSet(env().ADMIN_EMAILS);
}

/**
 * Super admins (platform owners). When SUPER_ADMIN_EMAILS is not set, the ADMIN_EMAILS
 * bootstrap list are the owners; other staff admins are then appointed in the admin console.
 */
export function superAdminEmails(): Set<string> {
  const e = env();
  return emailSet(e.SUPER_ADMIN_EMAILS?.trim() ? e.SUPER_ADMIN_EMAILS : e.ADMIN_EMAILS);
}

/** Role an email is bootstrapped to from the environment (null = no env-granted role). */
export function bootstrapRole(email: string): 'superadmin' | 'admin' | null {
  const lower = email.toLowerCase();
  if (superAdminEmails().has(lower)) return 'superadmin';
  if (adminEmails().has(lower)) return 'admin';
  return null;
}

export function isProduction(): boolean {
  return env().NODE_ENV === 'production';
}
