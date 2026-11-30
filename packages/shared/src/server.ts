/**
 * Node-only helpers (`@storelens/shared/server`). Never import this entry from client code.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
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
