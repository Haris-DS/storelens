import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { isValidShopDomain } from '@storelens/shared';
import { verifyShopifyOAuthHmac } from '@storelens/shared/server';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import {
  exchangeCode,
  registerUninstallWebhook,
  sealToken,
  shopifyConfigured,
  syncConnection,
} from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/shopify/callback — Shopify redirects here after the merchant approves. Verifies the
 * HMAC, the state cookie (same browser, same shop, same signed-in user), exchanges the code for
 * an access token, stores it encrypted and runs a first sync.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const app = env().NEXT_PUBLIC_APP_URL;
  const back = (q: string) => NextResponse.redirect(new URL(`/account/shopify?${q}`, app));
  if (!shopifyConfigured()) return back('error=disabled');
  const url = new URL(req.url);
  const shop = url.searchParams.get('shop');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const jar = await cookies();
  const cookie = jar.get('sl_shopify_oauth')?.value ?? '';
  jar.delete({ name: 'sl_shopify_oauth', path: '/api/shopify' });

  const secret = env().SHOPIFY_API_SECRET ?? '';
  if (!verifyShopifyOAuthHmac(url.searchParams, secret)) return back('error=signature');
  if (!shop || !code || !state || !isValidShopDomain(shop)) return back('error=invalid');
  // Cookie = `${state}.${shop}.${userId}`: state and user id contain no dots; the shop does.
  const parts = cookie.split('.');
  const cookieState = parts[0] ?? '';
  const cookieUser = parts[parts.length - 1] ?? '';
  const cookieShop = parts.slice(1, -1).join('.');
  if (cookieState !== state || cookieShop !== shop) return back('error=state');

  const user = await currentUser();
  if (!user || user.id !== cookieUser) return back('error=session');

  let token: { accessToken: string; scope: string };
  try {
    token = await exchangeCode(shop, code);
  } catch (e) {
    console.warn('[shopify] token exchange failed', (e as Error).message);
    return back('error=exchange');
  }
  const conn = await db().shopifyConnection.upsert({
    where: { userId_shopDomain: { userId: user.id, shopDomain: shop } },
    create: {
      userId: user.id,
      shopDomain: shop,
      accessTokenEnc: sealToken(token.accessToken),
      scopes: token.scope,
    },
    update: {
      accessTokenEnc: sealToken(token.accessToken),
      scopes: token.scope,
      status: 'active',
      lastError: null,
    },
  });
  await registerUninstallWebhook(shop, token.accessToken);
  await syncConnection(conn.id);
  return back('connected=1');
}
