import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ db: () => ({}) }));
process.env.DATABASE_URL ??= 'postgresql://unused@localhost/unused';

const { mintClientCredentialsToken, verifyAccessToken, ShopifyApiError } =
  await import('@/lib/shopify');

const shop = 'demo-store.myshopify.com';
afterEach(() => vi.unstubAllGlobals());

describe('mintClientCredentialsToken (Dev Dashboard apps)', () => {
  it('exchanges the client ID + secret for a short-lived token', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ access_token: 'shpat_minted', scope: 'read_orders', expires_in: 86399 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const r = await mintClientCredentialsToken(
      shop,
      'client-id-1234567890',
      'secret-abcdefghijklmnop',
    );
    expect(r).toEqual({ token: 'shpat_minted', scopes: 'read_orders', expiresIn: 86399 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://${shop}/admin/oauth/access_token`);
    expect(JSON.parse(String(init.body))).toMatchObject({ grant_type: 'client_credentials' });
  });
  it('reports rejected credentials as a Shopify error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('bad', { status: 400 })),
    );
    await expect(
      mintClientCredentialsToken(shop, 'client-id-1234567890', 'secret-abcdefghijklmnop'),
    ).rejects.toBeInstanceOf(ShopifyApiError);
  });
  it('refuses a non-Shopify host', async () => {
    await expect(mintClientCredentialsToken('evil.example', 'a', 'b')).rejects.toThrow();
  });
});

describe('verifyAccessToken', () => {
  const answer = (scopes: string[]) =>
    vi.fn(async () =>
      Response.json({
        data: {
          shop: { name: 'Demo Store' },
          currentAppInstallation: { accessScopes: scopes.map((handle) => ({ handle })) },
        },
      }),
    );
  it('accepts a token that can read orders and returns its scopes', async () => {
    vi.stubGlobal('fetch', answer(['read_orders', 'read_customers']));
    expect(await verifyAccessToken(shop, 'shpat_x')).toEqual({
      scopes: 'read_orders,read_customers',
      shopName: 'Demo Store',
    });
  });
  it('explains which permission is missing', async () => {
    vi.stubGlobal('fetch', answer(['read_products']));
    await expect(verifyAccessToken(shop, 'shpat_x')).rejects.toThrow(/read_orders/);
  });
});
