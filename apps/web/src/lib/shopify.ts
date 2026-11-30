import 'server-only';
import {
  computeStoreSnapshot,
  isValidShopDomain,
  type ShopifyOrderLite,
  type StoreSnapshot,
} from '@storelens/shared';
import { decryptSecret, encryptSecret } from '@storelens/shared/server';
import { db } from './db';
import { env } from './env';

/**
 * Shopify Admin API connection (OAuth, read-only scopes). Shop domains are always validated to
 * `*.myshopify.com` before any request, access tokens are encrypted at rest, and every call is
 * server-side.
 */

export function shopifyConfigured(): boolean {
  const e = env();
  return Boolean(e.SHOPIFY_API_KEY && e.SHOPIFY_API_SECRET);
}

function tokenKey(): string {
  const e = env();
  return e.SHOPIFY_TOKEN_KEY ?? e.AUTH_SECRET;
}

export function callbackUrl(): string {
  return new URL('/api/shopify/callback', env().NEXT_PUBLIC_APP_URL).toString();
}

export function authorizeUrl(shop: string, state: string): string {
  const e = env();
  if (!isValidShopDomain(shop) || !e.SHOPIFY_API_KEY) throw new Error('Invalid shop');
  const u = new URL(`https://${shop}/admin/oauth/authorize`);
  u.searchParams.set('client_id', e.SHOPIFY_API_KEY);
  u.searchParams.set('scope', e.SHOPIFY_SCOPES);
  u.searchParams.set('redirect_uri', callbackUrl());
  u.searchParams.set('state', state);
  return u.toString();
}

export async function exchangeCode(
  shop: string,
  code: string,
): Promise<{ accessToken: string; scope: string }> {
  const e = env();
  if (!isValidShopDomain(shop)) throw new Error('Invalid shop');
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      client_id: e.SHOPIFY_API_KEY,
      client_secret: e.SHOPIFY_API_SECRET,
      code,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Token exchange failed (${res.status})`);
  const d = (await res.json()) as { access_token?: string; scope?: string };
  if (!d.access_token) throw new Error('No access token returned');
  return { accessToken: d.access_token, scope: d.scope ?? '' };
}

export const sealToken = (token: string) => encryptSecret(token, tokenKey());
const openToken = (sealed: string) => decryptSecret(sealed, tokenKey());

export class ShopifyApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function gql<T>(
  shop: string,
  token: string,
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  if (!isValidShopDomain(shop)) throw new Error('Invalid shop');
  const res = await fetch(`https://${shop}/admin/api/${env().SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-shopify-access-token': token },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 || res.status === 403)
    throw new ShopifyApiError('Access was revoked. Reconnect the store.', res.status);
  if (!res.ok) throw new ShopifyApiError(`Shopify API error (${res.status})`, res.status);
  const d = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (d.errors?.length) throw new ShopifyApiError(d.errors[0]?.message ?? 'GraphQL error', 400);
  if (!d.data) throw new ShopifyApiError('Empty response', 502);
  return d.data;
}

const SHOP_QUERY = `{
  shop { name currencyCode plan { displayName } primaryDomain { host } }
  themes(first: 1, roles: [MAIN]) { nodes { name } }
}`;

const ORDERS_QUERY = `query Orders($q: String!, $after: String, $lines: Boolean!) {
  orders(first: 50, after: $after, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      createdAt
      cancelledAt
      totalPriceSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
      lineItems(first: 5) @include(if: $lines) {
        nodes { title quantity originalTotalSet { shopMoney { amount } } }
      }
    }
  }
}`;

interface OrdersPage {
  orders: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      createdAt: string;
      cancelledAt: string | null;
      totalPriceSet: { shopMoney: { amount: string } };
      totalRefundedSet: { shopMoney: { amount: string } } | null;
      lineItems?: {
        nodes: Array<{
          title: string;
          quantity: number;
          originalTotalSet: { shopMoney: { amount: string } };
        }>;
      };
    }>;
  };
}

/** Fetch orders created in [from, to) — capped at `maxPages` × 50 orders. */
async function fetchOrders(
  shop: string,
  token: string,
  from: Date,
  to: Date,
  lines: boolean,
  maxPages = 20,
): Promise<{ orders: ShopifyOrderLite[]; truncated: boolean }> {
  const q = `created_at:>='${from.toISOString()}' created_at:<'${to.toISOString()}'`;
  const out: ShopifyOrderLite[] = [];
  let after: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const d: OrdersPage = await gql<OrdersPage>(shop, token, ORDERS_QUERY, { q, after, lines });
    for (const n of d.orders.nodes)
      out.push({
        createdAt: n.createdAt,
        total: n.totalPriceSet.shopMoney.amount,
        refunded: n.totalRefundedSet?.shopMoney.amount ?? '0',
        cancelled: Boolean(n.cancelledAt),
        lineItems: n.lineItems?.nodes.map((li) => ({
          title: li.title,
          quantity: li.quantity,
          total: li.originalTotalSet.shopMoney.amount,
        })),
      });
    if (!d.orders.pageInfo.hasNextPage) return { orders: out, truncated: false };
    after = d.orders.pageInfo.endCursor;
  }
  return { orders: out, truncated: true };
}

const RANGE_DAYS = 30;

/** Refresh shop details and the 30-day performance snapshot for one connection. */
export async function syncConnection(id: string): Promise<StoreSnapshot | null> {
  const prisma = db();
  const c = await prisma.shopifyConnection.findUnique({ where: { id } });
  if (!c || c.status === 'uninstalled') return null;
  try {
    const token = openToken(c.accessTokenEnc);
    const info = await gql<{
      shop: {
        name: string;
        currencyCode: string;
        plan: { displayName: string } | null;
        primaryDomain: { host: string } | null;
      };
      themes: { nodes: Array<{ name: string }> } | null;
    }>(c.shopDomain, token, SHOP_QUERY);
    const now = new Date();
    const start = new Date(now.getTime() - RANGE_DAYS * 86_400_000);
    const prevStart = new Date(start.getTime() - RANGE_DAYS * 86_400_000);
    const [current, previous] = await Promise.all([
      fetchOrders(c.shopDomain, token, start, now, true),
      fetchOrders(c.shopDomain, token, prevStart, start, false),
    ]);
    const prevSnap = computeStoreSnapshot(previous.orders, {
      rangeDays: RANGE_DAYS,
      currency: info.shop.currencyCode,
      now: start,
    });
    const snapshot = computeStoreSnapshot(current.orders, {
      rangeDays: RANGE_DAYS,
      currency: info.shop.currencyCode,
      now,
      truncated: current.truncated,
      previous: previous.truncated ? null : { revenue: prevSnap.revenue, orders: prevSnap.orders },
    });
    await prisma.shopifyConnection.update({
      where: { id },
      data: {
        status: 'active',
        shopName: info.shop.name,
        currency: info.shop.currencyCode,
        planName: info.shop.plan?.displayName ?? null,
        primaryDomain: info.shop.primaryDomain?.host ?? null,
        themeName: info.themes?.nodes[0]?.name ?? null,
        snapshot: snapshot as unknown as object,
        lastSyncedAt: now,
        lastError: null,
      },
    });
    return snapshot;
  } catch (e) {
    const revoked = e instanceof ShopifyApiError && (e.status === 401 || e.status === 403);
    await prisma.shopifyConnection.update({
      where: { id },
      data: {
        status: revoked ? 'uninstalled' : 'error',
        lastError: (e as Error).message.slice(0, 300),
      },
    });
    return null;
  }
}

/** Register the APP_UNINSTALLED webhook (best effort; also configurable in the app settings). */
export async function registerUninstallWebhook(shop: string, accessToken: string): Promise<void> {
  const url = new URL('/api/shopify/webhooks', env().NEXT_PUBLIC_APP_URL).toString();
  await gql(
    shop,
    accessToken,
    `mutation($url: URL!) {
      webhookSubscriptionCreate(topic: APP_UNINSTALLED, webhookSubscription: { callbackUrl: $url, format: JSON }) {
        userErrors { message }
      }
    }`,
    { url },
  ).catch((e) => console.warn('[shopify] webhook registration failed', (e as Error).message));
}

/** Uninstall the app from the store (revokes the token on Shopify's side). */
export async function revokeConnection(id: string): Promise<void> {
  const c = await db().shopifyConnection.findUnique({ where: { id } });
  if (!c) return;
  if (c.status !== 'uninstalled' && isValidShopDomain(c.shopDomain)) {
    try {
      await fetch(`https://${c.shopDomain}/admin/api_permissions/current.json`, {
        method: 'DELETE',
        headers: { 'x-shopify-access-token': openToken(c.accessTokenEnc) },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      /* the token is deleted below either way */
    }
  }
  await db().shopifyConnection.delete({ where: { id } });
}

export function snapshotOf(json: unknown): StoreSnapshot | null {
  if (!json || typeof json !== 'object' || !('daily' in json)) return null;
  return json as StoreSnapshot;
}
