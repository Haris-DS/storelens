import * as Sentry from '@sentry/nextjs';
import { SENTRY_PRIVACY_OPTIONS } from './lib/sentry-privacy';

/**
 * Next.js instrumentation hook: initialises Sentry for the Node and Edge runtimes. Without
 * SENTRY_DSN nothing is initialised and every Sentry call is a no-op.
 */
export async function register(): Promise<void> {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0.1,
    // Sentry 11 has no `sendDefaultPii`, and its `dataCollection` defaults include headers,
    // cookies, bodies and query strings: these options switch all of that off and scrub events.
    ...SENTRY_PRIVACY_OPTIONS,
    // No machine hostname on events (a developer's laptop name when the DSN is set locally).
    includeServerName: false,
  });
}

export const onRequestError = Sentry.captureRequestError;
