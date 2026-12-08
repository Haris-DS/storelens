import 'server-only';
import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';
import { inactiveAccountMessage, type UserStatus } from '@storelens/shared';
import { hashIp } from '@storelens/shared/server';
import { env } from './env';
import { captureApiError } from './observability';

/** Best-effort client IP behind Vercel / proxies. */
export function clientIp(req: Request): string | null {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip') ?? req.headers.get('cf-connecting-ip');
}

export function ipHashFor(req: Request): string | null {
  const ip = clientIp(req);
  return ip ? hashIp(ip, env().AUTH_SECRET) : null;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  const headers = new Headers();
  // Rate-limited responses advertise when to retry (RFC 9110 §10.2.3).
  const retryAfter = (details as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds;
  if (status === 429 && typeof retryAfter === 'number' && retryAfter > 0) {
    headers.set('Retry-After', String(Math.ceil(retryAfter)));
  }
  return NextResponse.json({ error: { code, message, details } }, { status, headers });
}

/** Parse a JSON body against a zod schema; throws ApiError(400) on failure. */
export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be JSON.');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request.', parsed.error.flatten());
  }
  return parsed.data;
}

/**
 * Wrap a route handler: ApiError → JSON error response; anything else → 500, reported to Sentry
 * (Next's onRequestError never sees errors that are turned into a response here).
 */
export function handle(fn: () => Promise<Response>): Promise<Response> {
  return fn().catch((error: unknown) => {
    if (error instanceof ApiError)
      return apiError(error.status, error.code, error.message, error.details);
    console.error('[api] unhandled error', error);
    captureApiError(error);
    return apiError(500, 'INTERNAL', 'Something went wrong. Please try again.');
  });
}

/** 403 for a signed-in account that may not use the app (pending, rejected or suspended). */
export function inactiveAccountError(status: UserStatus): NextResponse {
  return apiError(403, `ACCOUNT_${status.toUpperCase()}`, inactiveAccountMessage(status));
}
