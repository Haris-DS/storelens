/**
 * Node-only helpers (`@storelens/shared/server`). Never import this entry from client code.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { LIMITS } from './constants';

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/** URL-safe random token (base64url). */
export function randomToken(bytes: number = LIMITS.shareTokenBytes): string {
  return randomBytes(bytes).toString('base64url');
}

/**
 * Rate-limit identity for an IP. IPv4 addresses are used as-is. IPv6 addresses are reduced to
 * their /64 prefix: a single subscriber or VPS usually controls a whole /64, so per-address
 * limits could be bypassed by rotating through it. IPv4-mapped IPv6 (::ffff:1.2.3.4) is
 * unwrapped to the IPv4 address.
 */
export function rateLimitIpKey(ip: string): string {
  const raw =
    ip
      .trim()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? '';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(raw);
  if (mapped?.[1]) return mapped[1];
  if (!raw.includes(':')) return raw;
  const [head = '', tail = ''] = raw.toLowerCase().split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = raw.includes('::') ? 8 - headParts.length - tailParts.length : 0;
  const groups = [...headParts, ...Array<string>(Math.max(0, missing)).fill('0'), ...tailParts];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return raw;
  return `${groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(':')}::/64`;
}

/** Salted hash for IP addresses (ADR-005). Raw IPs are never stored; IPv6 is hashed per /64. */
export function hashIp(ip: string, secret: string): string {
  return sha256Hex(`${secret}:${rateLimitIpKey(ip)}`);
}

/** Constant-time string comparison for tokens. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** Stable hash of arbitrary JSON-serializable content (LLM cache keys). */
export function contentHash(value: unknown): string {
  return sha256Hex(stableStringify(value));
}

/** JSON.stringify with sorted object keys so equal objects hash equally. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object' && !(value instanceof Uint8Array)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/**
 * Shopify OAuth callback HMAC: hex HMAC-SHA256 of the query string (all params except `hmac`
 * and `signature`, sorted by key, `key=value` joined with `&`) using the app's API secret.
 */
export function verifyShopifyOAuthHmac(
  params: URLSearchParams | Record<string, string>,
  secret: string,
): boolean {
  const entries =
    params instanceof URLSearchParams ? [...params.entries()] : Object.entries(params);
  const given = entries.find(([k]) => k === 'hmac')?.[1];
  if (!given || !/^[a-f0-9]{64}$/i.test(given)) return false;
  const message = entries
    .filter(([k]) => k !== 'hmac' && k !== 'signature')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const expected = createHmac('sha256', secret).update(message).digest('hex');
  return safeEqualHex(expected, given.toLowerCase());
}

/** Shopify webhook HMAC: base64 HMAC-SHA256 of the raw body (X-Shopify-Hmac-Sha256 header). */
export function verifyShopifyWebhookHmac(
  rawBody: string,
  header: string | null,
  secret: string,
): boolean {
  if (!header) return false;
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** AES-256-GCM encryption for secrets at rest (e.g. Shopify access tokens). Key: any string. */
export function encryptSecret(plain: string, key: string): string {
  const k = createHash('sha256').update(key).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

export function decryptSecret(payload: string, key: string): string {
  const [v, iv, tag, data] = payload.split('.');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unsupported secret format');
  const k = createHash('sha256').update(key).digest();
  const decipher = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
