import { NextResponse } from 'next/server';
import { parseRangeQuery, type DemographicsSnapshot } from '@storelens/analytics';
import { getDemographics, loadDashboardStore } from '@/lib/analytics';
import { isEnabled } from '@/lib/features';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface DemographicsResponse {
  store: { id: string; domain: string; isDemo: boolean };
  snapshot: DemographicsSnapshot;
}

/** GET /api/stores/:id/demographics?range… — demographics snapshot. Feature-flagged. */
export function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    if (!isEnabled('demographics')) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const lookup = await loadDashboardStore(id);
    if (!lookup.ok) return apiError(lookup.status, lookup.code, lookup.message);
    const query = parseRangeQuery(Object.fromEntries(new URL(req.url).searchParams));
    const body: DemographicsResponse = {
      store: { id: lookup.store.id, domain: lookup.store.domain, isDemo: lookup.store.isDemo },
      snapshot: getDemographics(lookup.store, query),
    };
    return NextResponse.json(body, { headers: { 'Cache-Control': 'private, max-age=300' } });
  });
}
