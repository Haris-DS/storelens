import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeShopDomain } from '@storelens/shared';
import { randomToken } from '@storelens/shared/server';
import { currentUser } from '@/lib/auth';
import { isProduction } from '@/lib/env';
import { apiError, handle, parseBody } from '@/lib/request';
import { authorizeUrl, shopifyConfigured } from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Input = z.object({ shop: z.string().trim().min(2).max(200) });

/**
 * POST /api/shopify/connect — start OAuth for a *.myshopify.com store. Returns the Shopify
 * authorize URL; a short-lived httpOnly cookie binds the state to this browser and shop.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    if (!shopifyConfigured())
      return apiError(409, 'SHOPIFY_DISABLED', 'Shopify connection is not available yet.');
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in to connect a store.');
    if (user.status === 'suspended')
      return apiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
    const { shop: raw } = await parseBody(req, Input);
    const shop = normalizeShopDomain(raw);
    if (!shop)
      return apiError(
        400,
        'INVALID_SHOP',
        'Enter your store’s myshopify.com address (Shopify admin → Settings → Domains).',
      );
    const state = randomToken(24);
    (await cookies()).set('sl_shopify_oauth', `${state}.${shop}.${user.id}`, {
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'lax',
      path: '/api/shopify',
      maxAge: 600,
    });
    return NextResponse.json({ url: authorizeUrl(shop, state) });
  });
}
