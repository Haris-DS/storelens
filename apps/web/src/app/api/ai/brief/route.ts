import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AiBriefSchema, generateBrief, type AiBrief } from '@/lib/ai/brief';
import { aiConfigured } from '@/lib/ai/provider';
import { loadCaptureInsights } from '@/lib/audience';
import { db } from '@/lib/db';
import { loadReport } from '@/lib/report';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Input = z.union([
  z.object({ auditId: z.string().min(1).max(64) }),
  z.object({ shareToken: z.string().min(1).max(128) }),
]);

const Cache = z.object({ full: AiBriefSchema.optional(), limited: AiBriefSchema.optional() });

/**
 * POST /api/ai/brief — the AI CRO analyst's brief for a report the caller may view. Generated
 * once per variant (full report vs free report) and cached on the audit.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    if (!aiConfigured())
      return apiError(409, 'AI_DISABLED', 'The AI analyst is not available yet.');
    const input = await parseBody(req, Input);
    const data = await loadReport(input);
    if (!data || data.audit.status !== 'done')
      return apiError(404, 'NOT_FOUND', 'Report not found.');
    const variant = data.gated || data.limited ? 'limited' : 'full';
    const row = await db().audit.findUnique({
      where: { id: data.audit.id },
      select: { aiBrief: true },
    });
    const cache = Cache.safeParse(row?.aiBrief ?? {}).data ?? {};
    const cached = cache[variant];
    if (cached) return NextResponse.json({ brief: cached, cached: true });

    let brief: AiBrief;
    try {
      brief = await generateBrief(data, await loadCaptureInsights(data.audit.id));
    } catch (e) {
      console.error('[ai] brief failed', e);
      return apiError(502, 'AI_FAILED', 'The AI analyst is busy. Please try again in a minute.');
    }
    await db().audit.update({
      where: { id: data.audit.id },
      data: { aiBrief: { ...cache, [variant]: brief } },
    });
    return NextResponse.json({ brief, cached: false });
  });
}
