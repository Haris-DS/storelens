import { NextResponse } from 'next/server';
import { isValidShopDomain } from '@storelens/shared';
import { verifyShopifyWebhookHmac } from '@storelens/shared/server';
import { db } from '@/lib/db';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/shopify/webhooks — HMAC-verified Shopify webhooks.
 * - app/uninstalled: mark the connection uninstalled and wipe the token.
 * - shop/redact: delete everything for the shop.
 * - customers/data_request, customers/redact: StoreLens stores no customer personal data
 *   (only aggregated order totals and product titles), so there is nothing to return or erase.
 */
export async function POST(req: Request): Promise<Response> {
  const secret = env().SHOPIFY_API_SECRET;
  const body = await req.text();
  if (!secret || !verifyShopifyWebhookHmac(body, req.headers.get('x-shopify-hmac-sha256'), secret))
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  const topic = req.headers.get('x-shopify-topic') ?? '';
  const shop = req.headers.get('x-shopify-shop-domain') ?? '';
  if (!isValidShopDomain(shop)) return NextResponse.json({ ok: true });
  const prisma = db();
  if (topic === 'app/uninstalled') {
    await prisma.shopifyConnection.updateMany({
      where: { shopDomain: shop },
      data: { status: 'uninstalled', accessTokenEnc: '', lastError: 'App uninstalled in Shopify' },
    });
  } else if (topic === 'shop/redact') {
    await prisma.shopifyConnection.deleteMany({ where: { shopDomain: shop } });
  }
  return NextResponse.json({ ok: true });
}
