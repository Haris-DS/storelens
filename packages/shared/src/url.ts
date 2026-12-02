/**
 * Store URL normalization shared by the web app (input validation + cache key) and the
 * worker (first pipeline step). Network-level SSRF checks (DNS resolution, private ranges)
 * live in the worker; this module only does syntactic validation.
 */

export interface NormalizedStoreUrl {
  /** Canonical origin, e.g. `https://www.example.com` (no path, query or hash). */
  url: string;
  /** Hostname used as the store identity, lowercase, without a leading `www.`. */
  domain: string;
  /** Hostname exactly as it will be requested (keeps `www.`). */
  hostname: string;
  /**
   * The specific page the merchant pasted (origin + path, no query or hash), or null when they
   * entered the homepage. Product and collection links are audited as that exact page.
   */
  entryUrl: string | null;
}

export class InvalidStoreUrlError extends Error {
  override readonly name = 'InvalidStoreUrlError';
  constructor(
    message: string,
    public readonly reason:
      | 'empty'
      | 'unparseable'
      | 'scheme'
      | 'credentials'
      | 'ip_literal'
      | 'localhost'
      | 'no_tld'
      | 'reserved_tld',
  ) {
    super(message);
  }
}

const RESERVED_TLDS = new Set([
  'local',
  'localhost',
  'internal',
  'intranet',
  'lan',
  'home',
  'corp',
  'test',
  'example',
  'invalid',
  'onion',
]);

/**
 * Normalize user input into a canonical store origin.
 * - adds `https://` when no scheme is present
 * - lowercases the host, strips default ports, path, query and hash
 * - rejects non-http(s) schemes, embedded credentials, IP literals and local/reserved hosts
 */
export function normalizeStoreUrl(input: string): NormalizedStoreUrl {
  const trimmed = input.trim();
  if (!trimmed) throw new InvalidStoreUrlError('Enter your store URL.', 'empty');

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new InvalidStoreUrlError('That does not look like a valid URL.', 'unparseable');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new InvalidStoreUrlError('Only http and https URLs are supported.', 'scheme');
  }
  if (parsed.username || parsed.password) {
    throw new InvalidStoreUrlError(
      'URLs with embedded credentials are not allowed.',
      'credentials',
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');

  if (isIpLiteral(hostname)) {
    throw new InvalidStoreUrlError('Enter a domain name, not an IP address.', 'ip_literal');
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new InvalidStoreUrlError('Local addresses cannot be audited.', 'localhost');
  }
  const labels = hostname.split('.');
  const tld = labels.at(-1);
  if (labels.length < 2 || tld === undefined || labels.some((l) => l.length === 0)) {
    throw new InvalidStoreUrlError('Enter a full domain, like mystore.com.', 'no_tld');
  }
  if (RESERVED_TLDS.has(tld)) {
    throw new InvalidStoreUrlError(
      'That domain cannot be reached from the public internet.',
      'reserved_tld',
    );
  }

  const isDefaultPort =
    parsed.port === '' ||
    (parsed.protocol === 'https:' && parsed.port === '443') ||
    (parsed.protocol === 'http:' && parsed.port === '80');
  const origin = `${parsed.protocol}//${hostname}${isDefaultPort ? '' : `:${parsed.port}`}`;

  // Keep the page path (not query/hash: those are tracking parameters like ?utm_source or
  // ?fbclid). Collapse duplicate and trailing slashes so equivalent links compare equal.
  const path = parsed.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  const entryUrl = path && path !== '/' && path.length <= 1000 ? `${origin}${path}` : null;

  return {
    url: origin,
    hostname,
    domain: hostname.startsWith('www.') ? hostname.slice(4) : hostname,
    entryUrl,
  };
}

/** True for IPv4 dotted quads and bracketed/raw IPv6 literals. */
export function isIpLiteral(hostname: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true;
  if (hostname.includes(':')) return true;
  return false;
}

/** Hostname of a URL (lowercase) or null when unparseable. */
export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Same registrable site, ignoring `www.` (e.g. example.com vs www.example.com). */
export function isSameSite(a: string, b: string): boolean {
  const strip = (h: string) => h.toLowerCase().replace(/^www\./, '');
  return strip(a) === strip(b);
}

/** Whether `url` points to a different site than `baseHostname` (third-party). */
export function isThirdParty(url: string, baseHostname: string): boolean {
  const host = hostnameOf(url);
  if (!host) return false;
  if (isSameSite(host, baseHostname)) return false;
  // Treat subdomains of the store (cdn.mystore.com) as first party.
  const base = baseHostname.toLowerCase().replace(/^www\./, '');
  return !host.endsWith(`.${base}`);
}

/**
 * A post-login redirect target that can only stay on this site. Accepts a path starting with a
 * single "/" and rejects anything a browser could treat as another origin: "//host",
 * "/\\host" (browsers normalise backslashes to slashes), schemes, and control characters
 * (tab/newline are stripped by URL parsers, so "/\t/host" would become "//host").
 */
export function isSafeRedirectPath(raw: string | null | undefined): raw is string {
  if (!raw || raw.length > 500) return false;
  if (!raw.startsWith('/')) return false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f || c === 0x5c /* backslash */) return false;
  }
  if (raw.startsWith('//')) return false;
  try {
    const base = 'https://storelens.invalid';
    return new URL(raw, base).origin === base;
  } catch {
    return false;
  }
}

export function safeRedirectPath(raw: string | null | undefined, fallback: string): string {
  return isSafeRedirectPath(raw) ? raw : fallback;
}
