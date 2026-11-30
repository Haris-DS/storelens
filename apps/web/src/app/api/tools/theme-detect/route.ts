import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  detectShopifyStorefront,
  InvalidStoreUrlError,
  normalizeStoreUrl,
} from '@storelens/shared';
import { apiError, handle, ipHashFor, parseBody } from '@/lib/request';
import { allowRequest } from '@/lib/memory-rate-limit';
import { BlockedTargetError, safeGetHtml } from '@/lib/safe-fetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const InputSchema = z.object({ url: z.string().trim().min(3).max(300) });

/**
 * POST /api/tools/theme-detect — which Shopify theme does a store use? Fetches the public
 * homepage once (SSRF-guarded) and reads the `Shopify.theme` object every storefront prints.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    if (!allowRequest(`theme:${ipHashFor(req) ?? 'anon'}`, 20, 10 * 60 * 1000))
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
