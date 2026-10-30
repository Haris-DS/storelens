import type dns from 'node:dns';
import { Agent, fetch as undiciFetch, type Dispatcher } from 'undici';
import { CRAWL_BUDGET } from '@storelens/shared';
import { BlockedAddressError, isAllowedScheme, type DnsGuard } from './ssrf';

export interface SafeFetchOptions {
  method?: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  body?: string;
  /** Per-request timeout. */
  timeoutMs?: number;
  /** Maximum body bytes to read; larger bodies are truncated (`truncated: true`). */
  maxBodyBytes?: number;
  /** Max redirects to follow (each hop is re-validated). */
  maxRedirects?: number;
}

/** Anything that can fetch a URL for the pipeline (undici client or the browser-backed client). */
export interface HttpFetcher {
  fetch(url: string, options?: SafeFetchOptions): Promise<SafeFetchResult>;
}

export interface SafeFetchResult {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  truncated: boolean;
  redirects: string[];
  contentType: string | null;
  durationMs: number;
}

export class HttpError extends Error {
  override readonly name = 'HttpError';
  constructor(
    message: string,
    public readonly code: 'TIMEOUT' | 'TOO_MANY_REDIRECTS' | 'BAD_SCHEME' | 'NETWORK' | 'BLOCKED',
    cause?: unknown,
  ) {
    super(message, { cause });
  }
}

/**
 * HTTP client for the crawler's non-browser requests (homepage HTML, /products.json, robots.txt,
 * PSI). Every hop's hostname is resolved through the DnsGuard and the TCP connection is pinned
 * to the verified addresses via undici's custom `lookup`, so DNS rebinding between check and
 * connect cannot redirect us to a private address.
 */
export class SafeHttpClient {
  private readonly agent: Dispatcher;

  constructor(
    private readonly guard: DnsGuard,
    private readonly userAgent: string,
  ) {
    this.agent = new Agent({
      connect: {
        timeout: 10_000,
        lookup: (hostname, options, callback) => {
          this.guard
            .resolve(hostname)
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
                const first = addresses[0];
                if (!first) {
                  callback(new Error(`no addresses for ${hostname}`), '', 4);
                  return;
                }
                (
                  callback as (
                    err: NodeJS.ErrnoException | null,
                    address: string,
                    family: number,
                  ) => void
                )(null, first, family(first));
              }
            })
            .catch((error: unknown) => {
              callback(error instanceof Error ? error : new Error(String(error)), '', 4);
            });
        },
      },
    });
  }

  async fetch(url: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
    const {
      method = 'GET',
      headers = {},
      body,
      timeoutMs = 20_000,
      maxBodyBytes = 3_000_000,
      maxRedirects = CRAWL_BUDGET.maxRedirects,
    } = options;

    const started = Date.now();
    const redirects: string[] = [];
    let current = url;

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const parsed = new URL(current);
      if (!isAllowedScheme(parsed))
        throw new HttpError(`Refusing non-http(s) URL ${current}`, 'BAD_SCHEME');
      try {
        await this.guard.resolve(parsed.hostname);
      } catch (error) {
        if (error instanceof BlockedAddressError)
          throw new HttpError(error.message, 'BLOCKED', error);
        throw new HttpError(`DNS lookup failed for ${parsed.hostname}`, 'NETWORK', error);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await undiciFetch(current, {
          method,
          headers: {
            'user-agent': this.userAgent,
            accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
            'accept-language': 'en-US,en;q=0.9',
            ...headers,
          },
          body: method === 'POST' ? body : undefined,
          redirect: 'manual',
          signal: controller.signal,
          dispatcher: this.agent,
        });
      } catch (error) {
        clearTimeout(timer);
        if (controller.signal.aborted)
          throw new HttpError(`Timed out fetching ${current}`, 'TIMEOUT', error);
        throw new HttpError(`Network error fetching ${current}`, 'NETWORK', error);
      }

      if (response.status >= 300 && response.status < 400) {
        clearTimeout(timer);
        const location = response.headers.get('location');
        await response.body?.cancel().catch(() => undefined);
        if (!location) break;
        const next = new URL(location, current).toString();
        redirects.push(next);
        current = next;
        if (hop === maxRedirects)
          throw new HttpError(
            `More than ${maxRedirects} redirects from ${url}`,
            'TOO_MANY_REDIRECTS',
          );
        continue;
      }

      // Read the body with a byte cap.
      let text = '';
      let truncated = false;
      try {
        if (response.body) {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let received = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.byteLength;
            if (received > maxBodyBytes) {
              text += decoder.decode(
                value.subarray(0, Math.max(0, value.byteLength - (received - maxBodyBytes))),
                { stream: true },
              );
              truncated = true;
              await reader.cancel().catch(() => undefined);
              break;
            }
            text += decoder.decode(value, { stream: true });
          }
          text += decoder.decode();
        }
      } catch (error) {
        clearTimeout(timer);
        if (controller.signal.aborted)
          throw new HttpError(`Timed out reading ${current}`, 'TIMEOUT', error);
        throw new HttpError(`Network error reading ${current}`, 'NETWORK', error);
      }
      clearTimeout(timer);

      const headerRecord: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headerRecord[key.toLowerCase()] = value;
      });

      return {
        url,
        finalUrl: current,
        status: response.status,
        headers: headerRecord,
        body: text,
        truncated,
        redirects,
        contentType: response.headers.get('content-type'),
        durationMs: Date.now() - started,
      };
    }
    throw new HttpError(`Redirect without Location header from ${current}`, 'NETWORK');
  }

  async close(): Promise<void> {
    await this.agent.close();
  }
}

/** Serializes requests with a minimum interval (PRD: 1 request/sec per audit). */
export class RequestThrottle {
  private last = 0;
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly minIntervalMs: number = CRAWL_BUDGET.minRequestIntervalMs) {}

  /** Resolves when the caller may issue the next request. */
  wait(): Promise<void> {
    const next = this.chain.then(async () => {
      const now = Date.now();
      const delay = Math.max(0, this.last + this.minIntervalMs - now);
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      this.last = Date.now();
    });
    this.chain = next.catch(() => undefined);
    return next;
  }
}
