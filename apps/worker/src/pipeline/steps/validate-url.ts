import {
  InvalidStoreUrlError,
  normalizeStoreUrl,
  type NormalizedStoreUrl,
} from '@storelens/shared';
import { BlockedAddressError, DnsResolutionError, type DnsGuard } from '../../net/ssrf.js';
import { AuditError } from '../errors.js';

export interface ValidatedUrl extends NormalizedStoreUrl {
  addresses: string[];
}

/**
 * Step 1 — Validate & normalize the URL (PRD §2.3). Syntactic normalization comes from
 * @storelens/shared; here we add DNS resolution and the public-address check.
 */
export async function validateUrl(input: string, guard: DnsGuard): Promise<ValidatedUrl> {
  let normalized: NormalizedStoreUrl;
  try {
    normalized = normalizeStoreUrl(input);
  } catch (error) {
    if (error instanceof InvalidStoreUrlError) {
      const code =
        error.reason === 'ip_literal' ||
        error.reason === 'localhost' ||
        error.reason === 'reserved_tld'
          ? 'BLOCKED_IP'
          : 'INVALID_URL';
      throw new AuditError(code, error.message, { cause: error });
    }
    throw error;
  }

  try {
    const addresses = await guard.resolve(normalized.hostname);
    return { ...normalized, addresses };
  } catch (error) {
    if (error instanceof BlockedAddressError)
      throw new AuditError('BLOCKED_IP', error.message, { cause: error });
    if (error instanceof DnsResolutionError)
      throw new AuditError('DNS_FAILED', error.message, { cause: error });
    throw error;
  }
}
