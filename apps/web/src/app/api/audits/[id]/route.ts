import { NextResponse } from 'next/server';
import { getAuditStatus } from '@/lib/audits';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/audits/:id — polled by the progress screen (ADR-004). */
export function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const status = await getAuditStatus(id);
    if (!status) return apiError(404, 'NOT_FOUND', 'Audit not found.');
    return NextResponse.json(status, { headers: { 'cache-control': 'no-store' } });
  });
}
