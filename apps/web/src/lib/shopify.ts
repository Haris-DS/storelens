import 'server-only';
import {
  computeStoreInsights,
  computeStoreSnapshot,
  isValidShopDomain,
  sanitizePixels,
  type PixelConfig,
  type ShopifyOrderLite,
  type StoreSnapshot,
} from '@storelens/shared';
import { countryName } from '@storelens/analytics';
import { decryptSecret, encryptSecret, randomToken } from '@storelens/shared/server';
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

/** Short-lived tokens minted from Dev Dashboard client credentials, per connection. */
const mintedTokens = new Map<string, { token: string; expiresAt: number }>();

/**
 * Exchange a Dev Dashboard app's client ID + secret for an access token (client credentials
 * grant). Only works for apps installed on a store of the same organization — i.e. the
 * merchant's own app on their own store.
 */
export async function mintClientCredentialsToken(
  shop: string,
  clientId: string,
  clientSecret: string,
): Promise<{ token: string; scopes: string; expiresIn: number }> {
  if (!isValidShopDomain(shop)) throw new Error('Invalid shop');
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new ShopifyApiError(`Token request failed (HTTP ${res.status})`, res.status);
  const d = (await res.json()) as { access_token?: string; scope?: string; expires_in?: number };
  if (!d.access_token) throw new ShopifyApiError('Shopify returned no access token', 502);
  return { token: d.access_token, scopes: d.scope ?? '', expiresIn: d.expires_in ?? 3600 };
}

export const sealClientCredentials = (clientId: string, clientSecret: string) =>
  encryptSecret(`${clientId}:${clientSecret}`, tokenKey());

/** The access token to call the Admin API with, whatever way the store was connected. */
async function accessTokenFor(c: {
  id: string;
  shopDomain: string;
  authMode: string;
  accessTokenEnc: string;
  clientCredentialsEnc: string | null;
}): Promise<string> {
  if (c.authMode !== 'client_credentials' || !c.clientCredentialsEnc)
    return openToken(c.accessTokenEnc);
  const cached = mintedTokens.get(c.id);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const plain = openToken(c.clientCredentialsEnc);
  const i = plain.indexOf(':');
  const minted = await mintClientCredentialsToken(
    c.shopDomain,
    plain.slice(0, i),
    plain.slice(i + 1),
  );
  mintedTokens.set(c.id, { token: minted.token, expiresAt: Date.now() + minted.expiresIn * 1000 });
  return minted.token;
}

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

const ORDERS_QUERY = `query Orders($q: String!, $after: String, $lines: Boolean!, $address: Boolean!, $customers: Boolean!) {
  orders(first: 50, after: $after, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      createdAt
      cancelledAt
      sourceName
      totalPriceSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
      totalDiscountsSet { shopMoney { amount } }
      shippingAddress @include(if: $address) { countryCodeV2 }
      customer @include(if: $customers) { numberOfOrders }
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
      sourceName?: string | null;
      totalPriceSet: { shopMoney: { amount: string } };
      totalRefundedSet: { shopMoney: { amount: string } } | null;
      totalDiscountsSet?: { shopMoney: { amount: string } } | null;
      shippingAddress?: { countryCodeV2: string | null } | null;
      customer?: { numberOfOrders: string | number | null } | null;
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

/**
 * Fetch orders created in [from, to) — capped at `maxPages` × 50 orders. The shipping country
 * and the customer's order count are protected data: if the token cannot read them, retry
 * without (the analysis then shows those parts as unavailable).
 */
async function fetchOrders(
  shop: string,
  token: string,
  from: Date,
  to: Date,
  lines: boolean,
  maxPages = 20,
  scopes = '',
): Promise<{ orders: ShopifyOrderLite[]; truncated: boolean }> {
  const wantCustomers = /read_customers/.test(scopes);
  try {
    return await fetchOrdersWith(shop, token, from, to, lines, maxPages, true, wantCustomers);
  } catch (e) {
    if (!(e instanceof ShopifyApiError) || e.status !== 400) throw e;
    return fetchOrdersWith(shop, token, from, to, lines, maxPages, false, false);
  }
}

async function fetchOrdersWith(
  shop: string,
  token: string,
  from: Date,
  to: Date,
  lines: boolean,
  maxPages: number,
  address: boolean,
  customers: boolean,
): Promise<{ orders: ShopifyOrderLite[]; truncated: boolean }> {
  const q = `created_at:>='${from.toISOString()}' created_at:<'${to.toISOString()}'`;
  const out: ShopifyOrderLite[] = [];
  let after: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const d: OrdersPage = await gql<OrdersPage>(shop, token, ORDERS_QUERY, {
      q,
      after,
      lines,
      address,
      customers,
    });
    for (const n of d.orders.nodes)
      out.push({
        createdAt: n.createdAt,
        total: n.totalPriceSet.shopMoney.amount,
        refunded: n.totalRefundedSet?.shopMoney.amount ?? '0',
        cancelled: Boolean(n.cancelledAt),
        channel: n.sourceName ?? null,
        discount: n.totalDiscountsSet?.shopMoney.amount ?? '0',
        ...(address ? { country: n.shippingAddress?.countryCodeV2 ?? null } : {}),
        ...(customers
          ? {
              customerOrders:
                n.customer?.numberOfOrders != null ? Number(n.customer.numberOfOrders) : null,
            }
          : {}),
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
    const token = await accessTokenFor(c);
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
      fetchOrders(c.shopDomain, token, start, now, true, 20, c.scopes),
      fetchOrders(c.shopDomain, token, prevStart, start, false, 20, c.scopes),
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
    const settings = await fetchSettings(c.shopDomain, token).catch((e) => {
      console.warn('[shopify] settings read failed', (e as Error).message);
      return null;
    });
    snapshot.insights = computeStoreInsights(
      current.orders.filter((o) => {
        const at = new Date(o.createdAt);
        return at >= start && at <= now;
      }),
      { timeZone: settings?.timezone ?? null, countryName: (code) => countryName(code) ?? code },
    );
    await prisma.shopifyConnection.update({
      where: { id },
      data: {
        ...(settings ? { settings: settings as unknown as object } : {}),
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
  // Only uninstall our own OAuth app. A token or client credentials belong to the merchant's
  // own app: disconnecting deletes our copy, it must not uninstall their app.
  if (c.authMode === 'oauth' && c.status !== 'uninstalled' && isValidShopDomain(c.shopDomain)) {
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

// --- Settings ---------------------------------------------------------------------------------

export interface StoreSettings {
  currency: string;
  presentmentCurrencies: string[];
  shipsToCountries: string[];
  taxesIncluded: boolean | null;
  timezone: string | null;
  /** SHOPIFY_PAY / APPLE_PAY / GOOGLE_PAY / ANDROID_PAY; null when not readable. */
  wallets: string[] | null;
  readAt: string;
}

async function fetchSettings(shop: string, token: string): Promise<StoreSettings> {
  const base = await gql<{
    shop: {
      currencyCode: string;
      taxesIncluded: boolean | null;
      shipsToCountries: string[];
      enabledPresentmentCurrencies: string[];
      ianaTimezone: string | null;
    };
  }>(
    shop,
    token,
    `{ shop { currencyCode taxesIncluded shipsToCountries enabledPresentmentCurrencies ianaTimezone } }`,
  );
  // Wallets are a separate query: some API versions / plans don't expose them.
  const wallets = await gql<{ shop: { paymentSettings: { supportedDigitalWallets: string[] } } }>(
    shop,
    token,
    `{ shop { paymentSettings { supportedDigitalWallets } } }`,
  )
    .then((d) => d.shop.paymentSettings.supportedDigitalWallets)
    .catch(() => null);
  return {
    currency: base.shop.currencyCode,
    presentmentCurrencies: base.shop.enabledPresentmentCurrencies ?? [],
    shipsToCountries: base.shop.shipsToCountries ?? [],
    taxesIncluded: base.shop.taxesIncluded,
    timezone: base.shop.ianaTimezone,
    wallets,
    readAt: new Date().toISOString(),
  };
}

export function settingsOf(json: unknown): StoreSettings | null {
  if (!json || typeof json !== 'object' || !('shipsToCountries' in json)) return null;
  return json as StoreSettings;
}

// --- Pixels -----------------------------------------------------------------------------------

export function pixelLoaderUrl(pixelKey: string): string {
  return new URL(`/api/shopify/pixels/${pixelKey}`, env().NEXT_PUBLIC_APP_URL).toString();
}

export function pixelsOf(json: unknown): PixelConfig {
  return json && typeof json === 'object'
    ? sanitizePixels(json as Record<string, unknown>).pixels
    : {};
}

/**
 * Save the store's tracking pixels and install (or remove) the StoreLens loader ScriptTag.
 * Needs the write_script_tags scope; older connections must reconnect once to grant it.
 */
export async function savePixels(id: string, pixels: PixelConfig): Promise<{ installed: boolean }> {
  const prisma = db();
  const c = await prisma.shopifyConnection.findUniqueOrThrow({ where: { id } });
  if (c.status !== 'active') throw new ShopifyApiError('Reconnect the store first.', 409);
  const token = await accessTokenFor(c);
  const any = Object.keys(pixels).length > 0;
  const pixelKey = c.pixelKey ?? randomToken(18);

  if (!any) {
    if (c.scriptTagId)
      await gql(
        c.shopDomain,
        token,
        `mutation($id: ID!) { scriptTagDelete(id: $id) { userErrors { message } } }`,
        {
          id: c.scriptTagId,
        },
      ).catch(() => undefined);
    await prisma.shopifyConnection.update({
      where: { id },
      data: { pixels: {}, scriptTagId: null, pixelKey },
    });
    return { installed: false };
  }

  if (!/(^|,)\s*write_script_tags\s*(,|$)/.test(c.scopes))
    throw new ShopifyApiError(
      'This connection does not allow adding pixels yet. Reconnect the store to grant tracking access.',
      403,
    );
  let scriptTagId = c.scriptTagId;
  if (!scriptTagId) {
    const r = await gql<{
      scriptTagCreate: { scriptTag: { id: string } | null; userErrors: Array<{ message: string }> };
    }>(
      c.shopDomain,
      token,
      `mutation($input: ScriptTagInput!) { scriptTagCreate(input: $input) { scriptTag { id } userErrors { message } } }`,
      { input: { src: pixelLoaderUrl(pixelKey), displayScope: 'ONLINE_STORE', cache: false } },
    );
    if (!r.scriptTagCreate.scriptTag)
      throw new ShopifyApiError(
        r.scriptTagCreate.userErrors[0]?.message ?? 'Could not install the loader.',
        400,
      );
    scriptTagId = r.scriptTagCreate.scriptTag.id;
  }
  await prisma.shopifyConnection.update({
    where: { id },
    data: { pixels: pixels as unknown as object, pixelKey, scriptTagId },
  });
  return { installed: true };
}

/** Scopes StoreLens needs from a token; read_customers is optional (returning-customer share). */
export const REQUIRED_TOKEN_SCOPES = ['read_orders'] as const;

/**
 * Check a merchant-supplied Admin API access token (from a custom app they created in their
 * Shopify admin): it must open this shop and grant at least read_orders. Returns the granted
 * scopes, or throws ShopifyApiError with a merchant-facing message.
 */
export async function verifyAccessToken(
  shop: string,
  token: string,
): Promise<{ scopes: string; shopName: string }> {
  const d = await gql<{
    shop: { name: string };
    currentAppInstallation: { accessScopes: Array<{ handle: string }> } | null;
  }>(shop, token, `{ shop { name } currentAppInstallation { accessScopes { handle } } }`);
  const scopes = (d.currentAppInstallation?.accessScopes ?? []).map((s) => s.handle);
  const missing = REQUIRED_TOKEN_SCOPES.filter((s) => !scopes.includes(s));
  if (missing.length > 0)
    throw new ShopifyApiError(
      `The token is missing the ${missing.join(', ')} permission. In the app's Configuration, enable Admin API access for orders (read_orders), then reinstall the app and copy the new token.`,
      403,
    );
  return { scopes: scopes.join(','), shopName: d.shop.name };
}
