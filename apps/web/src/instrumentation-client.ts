import * as Sentry from '@sentry/nextjs';
import { SENTRY_PRIVACY_OPTIONS } from './lib/sentry-privacy';

// NEXT_PUBLIC_SENTRY_DSN is inlined at build time; unset = Sentry stays off in the browser.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0.05,
    replaysOnErrorSampleRate: 0,
    replaysSessionSampleRate: 0,
    ...SENTRY_PRIVACY_OPTIONS,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
