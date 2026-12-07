import 'server-only';
import * as Sentry from '@sentry/nextjs';
import { after } from 'next/server';
import { scrubUrl } from './sentry-privacy';

/**
 * Run best-effort work once the response has been sent. On Vercel `after()` keeps the function
 * alive until it finishes, so the request is neither slowed down nor failed by it. Outside a
 * request scope (scripts, tests) the task simply runs in the background. Errors are swallowed.
 */
export function afterResponse(task: () => Promise<unknown>): void {
  const run = async () => {
    try {
      await task();
    } catch {
      // Best effort by contract: telemetry and status bookkeeping never break a request.
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Ids and tokens in a request path collapse to [id], so the route tag has few values. */
export function routeTag(pathname: string): string {
  return scrubUrl(pathname)
    .split('/')
    .map((segment) =>
      /^\d+$/.test(segment) || segment.length >= 16 || (segment.length >= 6 && /\d/.test(segment))
        ? '[id]'
        : segment,
    )
    .join('/');
}

function pathnameOf(url: string): string {
  try {
    return new URL(url, 'http://localhost').pathname;
  } catch {
    return url;
  }
}

/** Method and route of the request being handled, from Sentry's per-request isolation scope. */
function requestTags(): Record<string, string> {
  const metadata = Sentry.getIsolationScope().getScopeData().sdkProcessingMetadata as {
    normalizedRequest?: { method?: unknown; url?: unknown };
  };
  const request = metadata.normalizedRequest;
  const tags: Record<string, string> = {};
  if (typeof request?.method === 'string') tags.method = request.method.toUpperCase();
  if (typeof request?.url === 'string') tags.route = routeTag(pathnameOf(request.url));
  return tags;
}

/**
 * Report an unexpected API error to Sentry, tagged with the method and route only (no body,
 * headers, query string or user), and flush it after the response so a serverless instance
 * that freezes right away still delivers it. No-op without SENTRY_DSN.
 */
export function captureApiError(error: unknown): void {
  Sentry.captureException(error, { tags: { area: 'api', ...requestTags() } });
  afterResponse(() => Sentry.flush(2_000));
}
