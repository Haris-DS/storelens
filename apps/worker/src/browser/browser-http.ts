import type { BrowserContext, Page, Response } from 'playwright';
import type { Logger } from 'pino';
import { HttpError, type SafeFetchOptions, type SafeFetchResult } from '../net/http';
import { isAllowedScheme } from '../net/ssrf';

/**
 * Store-facing HTTP through the audit browser.
 *
 * Shopify's edge (and other bot-protected storefronts) fingerprints non-browser clients:
 * the same request that Chromium gets a 200 for returns 429 to undici/curl. Everything we
 * fetch from the *store* therefore goes through a real page: HTML via navigation, JSON and
 * robots.txt via same-origin `fetch()` inside the page. The audit browser already enforces
 * SSRF rules for every request it makes, redirect hops included (scheme filter, private-host
 * refusal and DNS pinning through the guard proxy), so this client inherits them. Non-store calls (PageSpeed Insights) keep using
 * `SafeHttpClient`.
 */
export class BrowserHttpClient {
  private pagePromise: Promise<Page> | undefined;

  constructor(
    private readonly context: BrowserContext,
    private readonly log: Logger,
  ) {}

  private page(): Promise<Page> {
    if (!this.pagePromise) this.pagePromise = this.context.newPage();
    return this.pagePromise;
  }

  async fetch(url: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
    const parsed = new URL(url);
    if (!isAllowedScheme(parsed))
      throw new HttpError(`Refusing non-http(s) URL ${url}`, 'BAD_SCHEME');
    const method = options.method ?? 'GET';
    const timeoutMs = options.timeoutMs ?? 20_000;
    const maxBodyBytes = options.maxBodyBytes ?? 3_000_000;
    const started = Date.now();
    const page = await this.page();

    const isDocument =
      method === 'GET' && !/\.(json|js|txt|xml)(\?|$)/i.test(parsed.pathname + parsed.search);
    if (isDocument) {
      let response: Response | null;
      try {
        response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (/Timeout/i.test(msg))
          throw new HttpError(`Timed out fetching ${url}`, 'TIMEOUT', error);
        if (/ERR_BLOCKED_BY_CLIENT|blockedbyclient/i.test(msg))
          throw new HttpError(`Blocked request to ${url}`, 'BLOCKED', error);
        throw new HttpError(`Navigation failed for ${url}`, 'NETWORK', error);
      }
      if (!response) throw new HttpError(`No response for ${url}`, 'NETWORK');
      // Let inline scripts (window.Shopify = …) run before serializing.
      await page.waitForTimeout(250);
      let body = await page.content();
      const truncated = body.length > maxBodyBytes;
      if (truncated) body = body.slice(0, maxBodyBytes);
      const redirects: string[] = [];
      for (let req = response.request().redirectedFrom(); req; req = req.redirectedFrom())
        redirects.unshift(req.url());
      const headers = lowerKeys(response.headers());
      return {
        url,
        finalUrl: page.url(),
        status: response.status(),
        headers,
        body,
        truncated,
        redirects,
        contentType: headers['content-type'] ?? null,
        durationMs: Date.now() - started,
      };
    }

    // JSON / text endpoints: same-origin fetch from inside a page of that origin.
    const currentOrigin = safeOrigin(page.url());
    if (currentOrigin !== parsed.origin) {
      try {
        await page.goto(`${parsed.origin}/`, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      } catch (error) {
        throw new HttpError(`Could not open ${parsed.origin} to fetch ${url}`, 'NETWORK', error);
      }
    }
    try {
      const result = await page.evaluate(
        async ({ target, method: m, body: b, headers: h, limit, timeout }) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeout);
          try {
            const res = await fetch(target, {
              method: m,
              body: m === 'POST' ? b : undefined,
              headers: { accept: 'application/json, text/plain;q=0.9, */*;q=0.8', ...h },
              credentials: 'include',
              redirect: 'follow',
              signal: controller.signal,
            });
            const text = await res.text();
            return {
              status: res.status,
              finalUrl: res.url,
              contentType: res.headers.get('content-type'),
              body: text.length > limit ? text.slice(0, limit) : text,
              truncated: text.length > limit,
            };
          } finally {
            clearTimeout(timer);
          }
        },
        {
          target: url,
          method,
          body: options.body,
          headers: options.headers ?? {},
          limit: maxBodyBytes,
          timeout: timeoutMs,
        },
      );
      return {
        url,
        finalUrl: result.finalUrl || url,
        status: result.status,
        headers: result.contentType ? { 'content-type': result.contentType } : {},
        body: result.body,
        truncated: result.truncated,
        redirects: [],
        contentType: result.contentType,
        durationMs: Date.now() - started,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.log.debug({ url, err: msg }, 'in-page fetch failed');
      if (/abort/i.test(msg)) throw new HttpError(`Timed out fetching ${url}`, 'TIMEOUT', error);
      throw new HttpError(`In-page fetch failed for ${url}`, 'NETWORK', error);
    }
  }

  async close(): Promise<void> {
    const page = await this.pagePromise?.catch(() => undefined);
    await page?.close().catch(() => undefined);
    this.pagePromise = undefined;
  }
}

function lowerKeys(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) out[k.toLowerCase()] = v;
  return out;
}

function safeOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
