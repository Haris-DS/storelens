import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  detectShopifyStorefront,
  InvalidStoreUrlError,
  normalizeStoreUrl,
} from '@storelens/shared';
import { apiError, handle, ipHashFor, parseBody } from '@/lib/request';
import { BlockedTargetError, safeGetHtml } from '@/lib/safe-fetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const InputSchema = z.object({ url: z.string().trim().min(3).max(300) });

/** Best-effort per-instance limiter (serverless instances each keep their own window). */
const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 20;
const hits = new Map<string, number[]>();
function allow(key: string): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= LIMIT) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return true;
}

/**
 * POST /api/tools/theme-detect — which Shopify theme does a store use? Fetches the public
 * homepage once (SSRF-guarded) and reads the `Shopify.theme` object every storefront prints.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    if (!allow(ipHashFor(req) ?? 'anon'))
      return apiError(429, 'RATE_LIMITED', 'Too many lookups. Please wait a few minutes.');
    const { url } = await parseBody(req, InputSchema);
    let target: ReturnType<typeof normalizeStoreUrl>;
    try {
      target = normalizeStoreUrl(url);
    } catch (e) {
      if (e instanceof InvalidStoreUrlError) return apiError(400, 'INVALID_URL', e.message);
      throw e;
    }
    let page;
    try {
      page = await safeGetHtml(target.url);
    } catch (e) {
      if (e instanceof BlockedTargetError)
        return apiError(400, 'BLOCKED_TARGET', 'That address is not a public website.');
      return apiError(
        502,
        'FETCH_FAILED',
        `We couldn’t load ${target.domain}. Check the URL and try again.`,
      );
    }
    if (page.status >= 400)
      return apiError(
        502,
        'FETCH_FAILED',
        `${target.domain} answered with HTTP ${page.status}. It may block automated visits.`,
      );
    const info = detectShopifyStorefront(page.html);
    const passwordProtected = /action="\/password"|template-password|storefront-password/i.test(
      page.html,
    );
    return NextResponse.json(
      {
        domain: target.domain,
        finalUrl: page.finalUrl,
        isShopify: info.isShopify,
        shop: info.shop,
        theme: info.theme,
        passwordProtected,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  });
}
