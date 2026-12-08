import 'server-only';
import dns from 'node:dns';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent, fetch as undiciFetch } from 'undici';

/**
 * SSRF-safe GET for user-supplied public URLs (theme detector). Every connection — including
 * after redirects — resolves DNS through a guard that refuses loopback, private, link-local,
 * CGNAT, multicast and reserved addresses, so DNS rebinding cannot reach internal services.
 * Bodies are capped and requests time out.
 */

const BLOCKED_V4 = new Set([
  'unspecified',
  'broadcast',
  'multicast',
  'linkLocal',
  'loopback',
  'carrierGradeNat',
  'private',
  'reserved',
]);
const BLOCKED_V6 = new Set([
  'unspecified',
  'loopback',
  'linkLocal',
  'uniqueLocal',
  'multicast',
  'reserved',
  'discard',
  'benchmarking',
  'amt',
  'as112v6',
  'deprecated',
  'orchid2',
]);

export function isBlockedIp(ip: string): boolean {
  let addr: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    addr = ipaddr.parse(ip);
  } catch {
    return true;
  }
  if (addr.kind() === 'ipv4') return BLOCKED_V4.has((addr as ipaddr.IPv4).range());
  const v6 = addr as ipaddr.IPv6;
  if (v6.isIPv4MappedAddress()) return isBlockedIp(v6.toIPv4Address().toString());
  const range = v6.range();
  if (range === 'rfc6145' || range === 'rfc6052' || range === '6to4' || range === 'teredo')
    return true;
  return BLOCKED_V6.has(range);
}

export class BlockedTargetError extends Error {
  override readonly name = 'BlockedTargetError';
}

/** Resolve and keep only public addresses (throws when none remain). */
async function publicAddresses(hostname: string): Promise<string[]> {
  const all = await dns.promises.lookup(hostname, { all: true });
  const ok = all.map((a) => a.address).filter((ip) => !isBlockedIp(ip));
  if (ok.length === 0) throw new BlockedTargetError(`${hostname} is not a public address`);
  return ok;
}

let agent: Agent | undefined;
function guardedAgent(): Agent {
  agent ??= new Agent({
    connect: {
      timeout: 8000,
      lookup: (hostname, options, callback) => {
        publicAddresses(hostname)
          .then((addresses) => {
            const family = (ip: string) => (ip.includes(':') ? 6 : 4);
            if (options.all) {
              callback(
                null,
                addresses.map((address) => ({
                  address,
                  family: family(address),
                })) as unknown as dns.LookupAddress[],
              );
            } else {
              const first = addresses[0] ?? '';
              (callback as (e: Error | null, a: string, f: number) => void)(
                null,
                first,
                family(first),
              );
            }
          })
          .catch((e: Error) => callback(e, '', 4));
      },
    },
  });
  return agent;
}

export interface SafeGetResult {
  status: number;
  finalUrl: string;
  html: string;
}

export async function safeGetHtml(
  url: string,
  {
    maxBytes = 3_000_000,
    timeoutMs = 12_000,
    maxRedirects = 4,
    accept = 'text/html,application/xhtml+xml',
  } = {},
): Promise<SafeGetResult> {
  const ua =
    process.env.CRAWLER_USER_AGENT ??
    'Mozilla/5.0 (compatible; StoreLensBot/1.0; +https://storelens.app/bot)';
  let current = new URL(url);
  const deadline = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (current.protocol !== 'https:' && current.protocol !== 'http:')
      throw new BlockedTargetError('Only http(s) URLs are allowed');
    if (current.username || current.password)
      throw new BlockedTargetError('URLs with credentials are not allowed');
    // The connect-time DNS guard is skipped by Node when the host is already an IP literal
    // (e.g. a redirect to http://127.0.0.1 or http://169.254.169.254), so check every hop here.
    const host = current.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host)) {
      if (isBlockedIp(host)) throw new BlockedTargetError('That address is not public');
    } else {
      if (/(^|\.)(localhost|local|internal|localdomain)$/i.test(host))
        throw new BlockedTargetError('That address is not public');
      await publicAddresses(host);
    }
    const res = await undiciFetch(current, {
      dispatcher: guardedAgent(),
      redirect: 'manual',
      signal: deadline,
      headers: { 'user-agent': ua, accept },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!loc) throw new Error('Redirect without location');
      current = new URL(loc, current);
      continue;
    }
    // Read at most maxBytes.
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          break;
        }
        chunks.push(value);
      }
    }
    const html = new TextDecoder().decode(Buffer.concat(chunks));
    return { status: res.status, finalUrl: current.toString(), html };
  }
  throw new Error('Too many redirects');
}
