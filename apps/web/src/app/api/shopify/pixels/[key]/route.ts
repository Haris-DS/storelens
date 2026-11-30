import { buildPixelLoader } from '@storelens/shared';
import { db } from '@/lib/db';
import { pixelsOf } from '@/lib/shopify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/shopify/pixels/:key — the storefront loader a store's ScriptTag points at. Public by
 * design (it is loaded by shoppers' browsers); contains only the store's public pixel ids.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ key: string }> },
): Promise<Response> {
  const { key } = await ctx.params;
  const headers = {
    'content-type': 'application/javascript; charset=utf-8',
    'cache-control': 'public, max-age=300',
    'access-control-allow-origin': '*',
  };
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(key))
    return new Response('/* not found */', { status: 404, headers });
  const c = await db().shopifyConnection.findUnique({
    where: { pixelKey: key },
    select: { pixels: true, status: true },
  });
  if (!c || c.status !== 'active') return new Response('/* inactive */', { status: 200, headers });
  return new Response(buildPixelLoader(pixelsOf(c.pixels)), { status: 200, headers });
}
