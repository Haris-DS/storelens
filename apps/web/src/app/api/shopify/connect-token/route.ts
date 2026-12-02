import { NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeShopDomain } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';
import {
  ShopifyApiError,
  mintClientCredentialsToken,
  sealClientCredentials,
  sealToken,
  syncConnection,
  verifyAccessToken,
} from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Secrets are never logged or returned; they are verified, then stored encrypted. */
const Input = z
  .object({
    shop: z.string().trim().min(2).max(200),
    /** Admin API access token from an older custom app (shpat_…). */
    token: z
      .string()
      .trim()
      .regex(
        /^shp(at|ca)_[A-Za-z0-9]{20,100}$/,
        'That does not look like an Admin API access token (it starts with shpat_).',
      )
      .optional(),
    /** Client ID + secret of an app created in Shopify's Dev Dashboard. */
    clientId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{16,100}$/, 'Check the Client ID.')
      .optional(),
    clientSecret: z.string().trim().min(16).max(200).optional(),
  })
  .refine((v) => Boolean(v.token) !== Boolean(v.clientId && v.clientSecret), {
    message: 'Enter either the Client ID and secret, or an access token.',
  });

/**
 * POST /api/shopify/connect-token — connect a store with the merchant's own app credentials:
 * a Client ID + secret from Shopify's Dev Dashboard (apps created since 2026; a short-lived
 * token is minted per sync), or an Admin API access token from an older custom app. Verified
 * against the shop (must grant read_orders), stored encrypted, first sync runs immediately.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in to connect a store.');
    if (user.status === 'suspended')
      return apiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
    const input = await parseBody(req, Input);
    const shop = normalizeShopDomain(input.shop);
    if (!shop)
      return apiError(
        400,
        'INVALID_SHOP',
        'Enter your store’s myshopify.com address (Shopify admin → Settings → Domains).',
      );

    let verified: { scopes: string; shopName: string };
    const client =
      input.clientId && input.clientSecret
        ? { id: input.clientId, secret: input.clientSecret }
        : null;
    const usesClient = client !== null;
    let token: string;
    try {
      token = client
        ? (await mintClientCredentialsToken(shop, client.id, client.secret)).token
        : (input.token ?? '');
      verified = await verifyAccessToken(shop, token);
    } catch (e) {
      if (e instanceof ShopifyApiError) {
        if (usesClient && (e.status === 400 || e.status === 401 || e.status === 403))
          return apiError(
            400,
            'CLIENT_REJECTED',
            'Shopify did not accept this Client ID and secret for that store. Check that the app is installed on this store and copy both values again from the Dev Dashboard (Settings).',
          );
        if (e.status === 401 || e.status === 404)
          return apiError(
            400,
            'TOKEN_REJECTED',
            'Shopify rejected this token for that store. Check the store address and copy the Admin API access token again.',
          );
        if (e.status === 403) return apiError(400, 'TOKEN_SCOPES', e.message);
      }
      throw e;
    }

    const conn = await db().shopifyConnection.upsert({
      where: { userId_shopDomain: { userId: user.id, shopDomain: shop } },
      create: {
        userId: user.id,
        shopDomain: shop,
        // Client-credentials connections mint a fresh token per sync; nothing long-lived stored.
        accessTokenEnc: sealToken(usesClient ? '' : token),
        authMode: usesClient ? 'client_credentials' : 'token',
        clientCredentialsEnc: client ? sealClientCredentials(client.id, client.secret) : null,
        scopes: verified.scopes,
        shopName: verified.shopName,
      },
      update: {
        accessTokenEnc: sealToken(usesClient ? '' : token),
        authMode: usesClient ? 'client_credentials' : 'token',
        clientCredentialsEnc: client ? sealClientCredentials(client.id, client.secret) : null,
        scopes: verified.scopes,
        status: 'active',
        lastError: null,
      },
    });
    const snapshot = await syncConnection(conn.id);
    return NextResponse.json({ id: conn.id, synced: snapshot !== null }, { status: 201 });
  });
}
