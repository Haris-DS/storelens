import type { Env } from '../../src/env';

/**
 * Worker settings for the queue tests: mock AI, local storage, private targets allowed (the
 * fixture store runs on 127.0.0.1) and `dnsOverride` ("host=127.0.0.1") for the store's hostname.
 */
export function queueTestEnv(storageDir: string, dnsOverride: string): Env {
  return {
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    NEXT_PUBLIC_APP_URL: 'https://storelens.test',
    DATABASE_URL: 'postgresql://unused',
    DATABASE_POOL_MAX: 1,
    REDIS_URL: 'redis://unused',
    WORKER_CONCURRENCY: 1,
    PORT: 0,
    LLM_PROVIDER: 'mock',
    GROQ_MODEL: 'llama-3.3-70b-versatile',
    GROQ_VISION: false,
    OPENROUTER_MODEL: 'openrouter/free',
    ANTHROPIC_API_KEY: undefined,
    ANTHROPIC_MODEL: 'claude-sonnet-5-5',
    ANTHROPIC_FAST_MODEL: 'claude-haiku-5-5',
    LLM_MAX_COST_CENTS_PER_AUDIT: 10,
    PAGESPEED_API_KEY: undefined,
    STORAGE_DRIVER: 'local',
    STORAGE_BUCKET_URL: undefined,
    STORAGE_BUCKET: 'audit-assets',
    STORAGE_REGION: 'us-east-1',
    STORAGE_ACCESS_KEY: undefined,
    STORAGE_SECRET_KEY: undefined,
    STORAGE_PUBLIC_URL: 'https://assets.test',
    STORAGE_LOCAL_DIR: storageDir,
    RESEND_API_KEY: undefined,
    EMAIL_FROM: 'StoreLens <reports@example.com>',
    ADMIN_NOTIFY_EMAIL: undefined,
    CRAWLER_USER_AGENT: 'Mozilla/5.0 (compatible; StoreLensBot/1.0; +https://storelens.test/bot)',
    ALLOW_PRIVATE_TARGETS: true,
    E2E_DNS_OVERRIDE: dnsOverride,
    SENTRY_DSN: undefined,
    RETENTION_MODE: 'report',
    BROWSER_SANDBOX: true,
  };
}
