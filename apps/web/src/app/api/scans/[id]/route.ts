import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DELETE /api/scans/:id?all=1 — delete one scan, or (all=1) every scan of that store. */
export function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const { id } = await ctx.params;
    const scan = await db().storeScan.findUnique({
      where: { id },
      select: { userId: true, domain: true },
    });
    if (!scan || scan.userId !== user.id) return apiError(404, 'NOT_FOUND', 'Scan not found.');
    const all = new URL(req.url).searchParams.get('all') === '1';
    await db().storeScan.deleteMany({
      where: all ? { userId: user.id, domain: scan.domain } : { id },
    });
    return NextResponse.json({ ok: true });
  });
}
