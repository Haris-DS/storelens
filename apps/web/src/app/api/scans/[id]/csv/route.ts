import { catalogToCsv } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';
import { productsOf } from '@/lib/store-scans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/scans/:id/csv — the scanned product list as a spreadsheet (owner only). */
export function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const { id } = await ctx.params;
    const scan = await db().storeScan.findUnique({
      where: { id },
      select: { userId: true, domain: true, origin: true, products: true, scannedAt: true },
    });
    if (!scan || scan.userId !== user.id) return apiError(404, 'NOT_FOUND', 'Scan not found.');
    const name = `${scan.domain.replace(/[^a-z0-9.-]/gi, '')}-products-${scan.scannedAt
      .toISOString()
      .slice(0, 10)}.csv`;
    // BOM so Excel opens UTF-8 product names correctly.
    return new Response(`\uFEFF${catalogToCsv(productsOf(scan.products), scan.origin)}`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'private, no-store',
      },
    });
  });
}
