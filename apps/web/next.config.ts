import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

// The monorepo keeps one .env at the repository root (worker and Prisma read it too). Next only
// loads env files from the app directory, so fill in from the root with Next's precedence order.
// `override: false` keeps anything already set (app-local files, Vercel dashboard variables).
const rootDir = path.resolve(import.meta.dirname, '../..');
const mode = process.env.NODE_ENV === 'production' ? 'production' : 'development';
loadEnv({
  path: [`.env.${mode}.local`, '.env.local', `.env.${mode}`, '.env'].map((f) =>
    path.join(rootDir, f),
  ),
  override: false,
  quiet: true,
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not write an AGENTS.md into the app on `next dev`; repo guidance lives in docs/.
  agentRules: false,
  // Workspace packages ship TypeScript sources (including the generated Prisma client); Next compiles them.
  transpilePackages: [
    '@storelens/shared',
    '@storelens/ui',
    '@storelens/checks',
    '@storelens/db',
    '@storelens/analytics',
    '@storelens/platform',
  ],
  // Server-only native/driver packages must not be bundled.
  serverExternalPackages: [
    '@prisma/client',
    '@prisma/adapter-pg',
    'pg',
    'bullmq',
    'ioredis',
    'cheerio',
    'sharp',
    'playwright',
  ],
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '**' }],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

// Source maps are uploaded only when SENTRY_AUTH_TOKEN is present (CI/Vercel); locally this is a no-op wrapper.
export default withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  telemetry: false,
  widenClientFileUpload: true,
});
