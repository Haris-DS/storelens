import { NextResponse } from 'next/server';
import { parseRangeQuery, type AnalyticsSnapshot } from '@storelens/analytics';
import { getAnalytics, loadDashboardStore } from '@/lib/analytics';
import { isEnabled } from '@/lib/features';
import { apiError, handle } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface AnalyticsResponse {
  store: { id: string; domain: string; isDemo: boolean };
  snapshot: AnalyticsSnapshot;
}

/**
 * GET /api/stores/:id/analytics?range=7d|28d|90d&start&end&compare=0|1 — the analytics
 * snapshot the dashboard renders (`id=demo` is the public demo store). Feature-flagged.
 */
export function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    if (!isEnabled('analytics')) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const lookup = await loadDashboardStore(id);
    if (!lookup.ok) return apiError(lookup.status, lookup.code, lookup.message);
    const query = parseRangeQuery(Object.fromEntries(new URL(req.url).searchParams));
    const body: AnalyticsResponse = {
      store: { id: lookup.store.id, domain: lookup.store.domain, isDemo: lookup.store.isDemo },
      snapshot: getAnalytics(lookup.store, query),
    };
    return NextResponse.json(body, { headers: { 'Cache-Control': 'private, max-age=300' } });
  });
}
