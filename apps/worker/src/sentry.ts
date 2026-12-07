import * as Sentry from '@sentry/node';
import type { AuditErrorCode } from '@storelens/shared';
import type { Env } from './env';

/**
 * Sentry for the worker. Same rule as LOG_REDACT (worker logs can be public): an event never
 * carries an audited store's URL or domain, an email address, a request body or local variables.
 *
 * - `dataCollection` turns off what Sentry 11 collects by default (headers, cookies, bodies,
 *   query strings, user info, stack-frame variables, AI and queue payloads).
 * - No tracing: spans would record the URL of every page the crawler visits.
 * - No breadcrumbs: in the worker they are outgoing HTTP requests (store URLs) and console lines.
 * - `beforeSend` replaces URLs (except `file:` paths in stack traces) and email addresses.
 */
export const SENTRY_DATA_COLLECTION: NonNullable<Sentry.NodeOptions['dataCollection']> = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
};

/**
 * Longest text redacted. Longer text (an error carrying page content, say) is cut to this
 * first; with the bounded patterns below, redaction stays linear in the length of the text.
 */
export const MAX_REDACT_CHARS = 8_192;

/** Any URL except `file:` (stack frames of the worker's own modules). */
const URL_PATTERN = /\b(?!file:)[a-z][a-z\d+.-]{0,31}:\/\/[^\s"'<>()]+/gi;
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,8}\.[a-z]{2,24}/gi;

/** `text` cut to MAX_REDACT_CHARS, without its last word (it may be half an email address). */
function capLength(text: string): string {
  if (text.length <= MAX_REDACT_CHARS) return text;
  const cut = text.slice(0, MAX_REDACT_CHARS);
  const end = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), cut.lastIndexOf('\t'));
  return end > 0 ? `${cut.slice(0, end)} [truncated]` : '[truncated]';
}

/** Replace the given exact strings, then any URL and email address. */
export function redactText(text: string, exact: readonly string[] = []): string {
  let out = text;
  // Exact strings first, on the whole text, so none is left half-cut by the length cap.
  for (const value of exact) out = out.split(value).join('[redacted]');
  return capLength(out).replace(URL_PATTERN, '[url]').replace(EMAIL, '[email]');
}

function redactDeep<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return redactText(value) as T;
  if (value === null || typeof value !== 'object' || depth > 6) return value;
  if (Array.isArray(value)) return value.map((v: unknown) => redactDeep(v, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) out[key] = redactDeep(v, depth + 1);
  return out as T;
}

/** Fields of Node's system errors (added by Sentry) that name hosts or files. */
const SYSTEM_ERROR_LOCATION_FIELDS = ['hostname', 'host', 'address', 'port', 'path', 'dest'];

/** `beforeSend` for the worker: no request or user data, no URLs or emails anywhere. */
export function scrubWorkerEvent<T extends Sentry.Event>(event: T): T {
  delete event.request;
  delete event.user;
  if (event.message) event.message = redactText(event.message);
  if (event.transaction) event.transaction = redactText(event.transaction);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = redactText(exception.value);
    for (const frame of exception.stacktrace?.frames ?? []) {
      if (frame.filename) frame.filename = redactText(frame.filename);
      if (frame.abs_path) frame.abs_path = redactText(frame.abs_path);
    }
  }
  const systemError = event.contexts?.node_system_error;
  if (systemError) for (const field of SYSTEM_ERROR_LOCATION_FIELDS) delete systemError[field];
  if (event.logentry) event.logentry = redactDeep(event.logentry);
  if (event.tags) event.tags = redactDeep(event.tags);
  if (event.extra) event.extra = redactDeep(event.extra);
  if (event.contexts) event.contexts = redactDeep(event.contexts);
  delete event.breadcrumbs;
  return event;
}

/** Initialise Sentry when SENTRY_DSN is set; otherwise every Sentry call stays a no-op. */
export function initSentry(env: Pick<Env, 'SENTRY_DSN' | 'NODE_ENV'>): void {
  if (!env.SENTRY_DSN) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    dataCollection: SENTRY_DATA_COLLECTION,
    includeServerName: false,
    maxBreadcrumbs: 0,
    beforeSend: (event) => scrubWorkerEvent(event),
  });
}

/** A copy of `error` (and its causes) with redacted message and stack; nothing else is kept. */
function sanitizeError(error: unknown, redact: (text: string) => string, depth = 0): Error {
  if (!(error instanceof Error)) return new Error(redact(String(error)));
  const safe = new Error(redact(error.message));
  safe.name = error.name;
  safe.stack = error.stack === undefined ? undefined : redact(error.stack);
  if (error.cause !== undefined && depth < 3) {
    safe.cause = sanitizeError(error.cause, redact, depth + 1);
  }
  return safe;
}

/** Audit failure codes on our side (bugs, browser crashes, our time budget) worth reporting. */
export function auditFailureLevel(code: AuditErrorCode): Sentry.SeverityLevel | null {
  if (code === 'INTERNAL' || code === 'BROWSER_CRASH') return 'error';
  if (code === 'TIMEOUT') return 'warning';
  // Merchant-side outcomes (invalid URL, password page, bot wall, robots.txt…) are expected.
  return null;
}

export interface AuditIssue {
  auditId: string;
  /** Pipeline step that was running (validate_url … persist) or a bookkeeping stage. */
  stage: string;
  code?: string;
  level?: Sentry.SeverityLevel;
  /** Exact strings removed before sending: store URL and domain, notify email, share token. */
  redact?: ReadonlyArray<string | null | undefined>;
}

/**
 * Report a swallowed audit error to Sentry, tagged with auditId and stage. The error is copied
 * with its message and stack redacted first, so the original (which may name the store or an
 * email address) never reaches Sentry's integrations.
 */
export function captureAuditIssue(error: unknown, issue: AuditIssue): void {
  const exact = (issue.redact ?? [])
    .filter((s): s is string => typeof s === 'string' && s.length >= 4)
    // Longest first, so a URL is replaced before the domain inside it.
    .sort((a, b) => b.length - a.length);
  Sentry.captureException(
    sanitizeError(error, (text) => redactText(text, exact)),
    {
      level: issue.level ?? 'error',
      tags: {
        auditId: issue.auditId,
        stage: issue.stage,
        ...(issue.code ? { code: issue.code } : {}),
      },
    },
  );
}
