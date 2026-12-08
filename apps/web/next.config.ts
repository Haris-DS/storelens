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

/**
 * Content-Security-Policy: only our own code plus the services the app uses (Cloudflare
 * Turnstile for bot checks, Supabase auth, Sentry). Inline scripts stay allowed because Next.js
 * and the theme switcher inject small bootstrap scripts; external script sources are locked.
 * The pixel loader (/api/shopify/pixels/…) runs on merchants' storefronts, not under this CSP.
 */
const dev = process.env.NODE_ENV !== 'production';
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://challenges.cloudflare.com${dev ? ' ws: http://localhost:*' : ''}`,
  'frame-src https://challenges.cloudflare.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  // HTTPS only, for two years, including subdomains.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
  // No `images.remotePatterns`: nothing renders remote images through next/image (evidence crops
  // are plain <img> from our own storage), and allowing every host made /_next/image an open
  // proxy that fetched and resized any URL on the internet at our expense. Default: local only.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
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
