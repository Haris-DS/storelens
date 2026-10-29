/**
 * Node-only helpers (`@storelens/shared/server`). Never import this entry from client code.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { LIMITS } from './constants.js';

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/** URL-safe random token (base64url). */
export function randomToken(bytes: number = LIMITS.shareTokenBytes): string {
  return randomBytes(bytes).toString('base64url');
}

/** Salted hash for IP addresses (ADR-005). Raw IPs are never stored. */
export function hashIp(ip: string, secret: string): string {
  return sha256Hex(`${secret}:${ip.trim()}`);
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
