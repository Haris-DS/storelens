/**
 * Privacy settings shared by every Sentry SDK in the web app (Node, Edge and browser).
 *
 * Sentry 11 removed `sendDefaultPii`. Its replacement, `dataCollection`, sends request headers,
 * cookies, bodies, query strings and user details unless told otherwise, so everything is
 * switched off below. The hooks then scrub whatever is left before it leaves the process:
 * query strings and fragments, report share tokens and pixel keys in paths, email addresses,
 * and any request data other than the method and the bare URL.
 *
 * No `server-only` import: instrumentation-client.ts uses it too.
 */
import type * as Sentry from '@sentry/nextjs';
import type { Breadcrumb, Event } from '@sentry/nextjs';

type InitOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;

export const SENTRY_DATA_COLLECTION: NonNullable<InitOptions['dataCollection']> = {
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
 * Longest text scrubbed. Sentry does not shorten most fields, so a huge error message or console
 * line is cut to this first. The patterns below are also bounded, so scrubbing stays linear in
 * the length of the text: hooks run inside requests and in the browser.
 */
export const MAX_SCRUB_CHARS = 8_192;

const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,8}\.[a-z]{2,24}/gi;
/** Credentials in a URL ("postgres://user:password@host"). */
const URL_CREDENTIALS = /\b([a-z][a-z\d+.-]{0,31}:\/\/)[^\s/?#@"'<>]{1,256}@/gi;
/**
 * The query string or fragment of a URL or path ("https://host/x?y", "/x#y"): a `?` or `#` in a
 * word that has a `/` before it. Matching the `?` first keeps the look-behind off other characters.
 */
const QUERY = /[?#](?<=\/[^\s?#"'<>]*[?#])[^\s"'<>]*/g;
/** Path segments that grant access: report share tokens and pixel ingest keys. */
const SECRET_SEGMENT = /\/(r|api\/shopify\/pixels)\/(?!\[|:)[^/?#\s"'<>]+/g;

/** `text` cut to MAX_SCRUB_CHARS, without its last word (it may be half an email address). */
function capLength(text: string): string {
  if (text.length <= MAX_SCRUB_CHARS) return text;
  const cut = text.slice(0, MAX_SCRUB_CHARS);
  const end = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), cut.lastIndexOf('\t'));
  return end > 0 ? `${cut.slice(0, end)} [truncated]` : '[truncated]';
}

/** Remove credentials, query strings, access tokens in paths and email addresses from text. */
export function scrubText(text: string): string {
  return capLength(text)
    .replace(URL_CREDENTIALS, '$1[redacted]@')
    .replace(QUERY, '')
    .replace(SECRET_SEGMENT, '/$1/[redacted]')
    .replace(EMAIL, '[email]');
}

/** A URL without its query string or fragment, scrubbed like {@link scrubText}. */
export function scrubUrl(url: string): string {
  return scrubText(url.split(/[?#]/, 1)[0] ?? '');
}

function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as T;
  if (value === null || typeof value !== 'object' || depth > 6) return value;
  if (Array.isArray(value)) return value.map((v: unknown) => scrubDeep(v, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) out[key] = scrubDeep(v, depth + 1);
  return out as T;
}

const URL_FIELDS = new Set(['url', 'from', 'to']);
/** Breadcrumb data that may hold request/response content or console arguments. */
const DROPPED_BREADCRUMB_DATA = /arguments|body|cookie|header|query|request|response|input/i;

/** `beforeBreadcrumb`: bare URLs only, no console arguments or request/response data. */
export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const out: Breadcrumb = { ...crumb };
  if (out.message) out.message = scrubText(out.message);
  if (out.data) {
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(out.data)) {
      if (DROPPED_BREADCRUMB_DATA.test(key)) continue;
      data[key] =
        URL_FIELDS.has(key) && typeof value === 'string' ? scrubUrl(value) : scrubDeep(value);
    }
    out.data = data;
  }
  return out;
}

/** `beforeSend`: keep only the request method and bare URL; scrub every free-text field. */
export function scrubEvent<T extends Event>(event: T): T {
  if (event.request) {
    const { method, url } = event.request;
    event.request = {
      ...(method ? { method } : {}),
      ...(url ? { url: scrubUrl(url) } : {}),
    };
  }
  delete event.user;
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubText(event.transaction);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.logentry) event.logentry = scrubDeep(event.logentry);
  if (event.tags) event.tags = scrubDeep(event.tags);
  if (event.extra) event.extra = scrubDeep(event.extra);
  if (event.contexts) event.contexts = scrubDeep(event.contexts);
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  return event;
}

/** Span attributes that may carry query strings, headers, cookies or personal data. */
const DROPPED_SPAN_ATTRIBUTE =
  /^(url\.(query|fragment)|http\.(query|fragment|client_ip)|client\.address|user_agent\.original)$|^(user|enduser)\.|^http\.(request|response)\.header\.|cookie/i;

/** `beforeSendSpan`: scrub the span name and string attributes, drop sensitive attributes. */
export function scrubSpan<T extends { name: string; attributes?: Record<string, unknown> }>(
  span: T,
): T {
  span.name = scrubText(span.name);
  const attributes = span.attributes;
  if (attributes) {
    for (const [key, value] of Object.entries(attributes)) {
      if (DROPPED_SPAN_ATTRIBUTE.test(key)) delete attributes[key];
      else if (typeof value === 'string') attributes[key] = scrubText(value);
    }
  }
  return span;
}

type PrivacyOptions = Pick<
  InitOptions,
  'dataCollection' | 'beforeSend' | 'beforeBreadcrumb' | 'beforeSendSpan'
>;

/** Spread into every `Sentry.init` call of the web app. */
export const SENTRY_PRIVACY_OPTIONS: PrivacyOptions = {
  dataCollection: SENTRY_DATA_COLLECTION,
  beforeSend: (event) => scrubEvent(event),
  beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  beforeSendSpan: (span) => scrubSpan(span),
};
