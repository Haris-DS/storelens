import dns from 'node:dns';
import ipaddr from 'ipaddr.js';

/**
 * SSRF protection (PRD §2.3, §8). The crawler may only talk to public unicast addresses.
 * Everything else — loopback, private, link-local, CGNAT, multicast, reserved, unspecified —
 * is refused. IPv6 transition addresses (v4-mapped, 6to4, Teredo) are checked through their
 * embedded IPv4 address or refused outright.
 */

const BLOCKED_V4_RANGES = new Set([
  'unspecified',
  'broadcast',
  'multicast',
  'linkLocal',
  'loopback',
  'carrierGradeNat',
  'private',
  'reserved',
]);

const BLOCKED_V6_RANGES = new Set([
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
    return true; // unparsable → refuse
  }
  if (addr.kind() === 'ipv4') {
    return BLOCKED_V4_RANGES.has((addr as ipaddr.IPv4).range());
  }
  const v6 = addr as ipaddr.IPv6;
  if (v6.isIPv4MappedAddress()) {
    return isBlockedIp(v6.toIPv4Address().toString());
  }
  const range = v6.range();
  if (range === 'rfc6145' || range === 'rfc6052' || range === '6to4' || range === 'teredo') {
    // Transition mechanisms can smuggle private v4 targets; refuse unless clearly public.
    return true;
  }
  return BLOCKED_V6_RANGES.has(range);
}

export class BlockedAddressError extends Error {
  override readonly name = 'BlockedAddressError';
  constructor(
    public readonly hostname: string,
    public readonly addresses: string[],
  ) {
    super(`Host ${hostname} resolves to a non-public address (${addresses.join(', ')})`);
  }
}

export class DnsResolutionError extends Error {
  override readonly name = 'DnsResolutionError';
  constructor(
    public readonly hostname: string,
    cause: unknown,
  ) {
    super(`Could not resolve ${hostname}`, { cause });
  }
}

export interface ResolveOptions {
  /** Allow private targets (local E2E only). */
  allowPrivate?: boolean;
  /** Injected for tests. */
  lookup?: (hostname: string) => Promise<string[]>;
}

async function defaultLookup(hostname: string): Promise<string[]> {
  const results = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => r.address);
}

/**
 * Resolve a hostname and verify that every address is public. Refusing on *any* blocked
 * address (rather than filtering) prevents mixed-record tricks.
 */
export async function resolvePublicAddresses(
  hostname: string,
  options: ResolveOptions = {},
): Promise<string[]> {
  const lookup = options.lookup ?? defaultLookup;
  let addresses: string[];
  try {
    addresses = await lookup(hostname);
  } catch (error) {
    throw new DnsResolutionError(hostname, error);
  }
  if (addresses.length === 0) throw new DnsResolutionError(hostname, new Error('no addresses'));
  if (!options.allowPrivate) {
    const blocked = addresses.filter(isBlockedIp);
    if (blocked.length > 0) throw new BlockedAddressError(hostname, blocked);
  }
  return addresses;
}

/**
 * Per-audit DNS cache: resolves each hostname once and reuses the verified addresses for
 * every subsequent request, which also pins the browser's view of the host for the audit.
 */
export class DnsGuard {
  private readonly cache = new Map<string, Promise<string[]>>();

  constructor(private readonly options: ResolveOptions = {}) {}

  resolve(hostname: string): Promise<string[]> {
    const key = hostname.toLowerCase();
    let pending = this.cache.get(key);
    if (!pending) {
      pending = resolvePublicAddresses(key, this.options).catch((error: unknown) => {
        this.cache.delete(key);
        throw error;
      });
      this.cache.set(key, pending);
    }
    return pending;
  }

  /** True when the host resolves to public addresses only (errors count as blocked). */
  async isAllowed(hostname: string): Promise<boolean> {
    try {
      await this.resolve(hostname);
      return true;
    } catch {
      return false;
    }
  }

  /** Hostnames resolved so far with their addresses (for --host-resolver-rules pinning). */
  async snapshot(): Promise<Array<{ hostname: string; addresses: string[] }>> {
    const out: Array<{ hostname: string; addresses: string[] }> = [];
    for (const [hostname, pending] of this.cache) {
      try {
        out.push({ hostname, addresses: await pending });
      } catch {
        // skip failed entries
      }
    }
    return out;
  }
}

/** Only http(s) may be crawled. */
export function isAllowedScheme(url: URL): boolean {
  return url.protocol === 'http:' || url.protocol === 'https:';
}
