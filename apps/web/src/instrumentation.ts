import * as Sentry from '@sentry/nextjs';

/** Next.js instrumentation hook: initialises Sentry for the Node and Edge runtimes. */
export async function register(): Promise<void> {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0.1,
    // Sentry 11 does not send PII by default; request bodies and headers are scrubbed.
  });
}

export const onRequestError = Sentry.captureRequestError;
