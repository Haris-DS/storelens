import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AiBriefSchema, generateBrief, type AiBrief } from '@/lib/ai/brief';
import { aiConfigured } from '@/lib/ai/provider';
import { loadCaptureInsights } from '@/lib/audience';
import { db } from '@/lib/db';
import { loadReport } from '@/lib/report';
import { allowRequest } from '@/lib/memory-rate-limit';
import { apiError, handle, ipHashFor, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Input = z.union([
  z.object({ auditId: z.string().min(1).max(64) }),
  z.object({ shareToken: z.string().min(1).max(128) }),
]);

const inflight = new Map<string, Promise<AiBrief>>();

const Cache = z.object({ full: AiBriefSchema.optional(), limited: AiBriefSchema.optional() });

/**
 * POST /api/ai/brief — the AI CRO analyst's brief for a report the caller may view. Generated
 * once per variant (full report vs free report) and cached on the audit.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    if (!aiConfigured())
      return apiError(409, 'AI_DISABLED', 'The AI analyst is not available yet.');
    if (!allowRequest(`brief:${ipHashFor(req) ?? 'anon'}`, 10, 10 * 60 * 1000))
      return apiError(429, 'RATE_LIMITED', 'Too many requests. Please wait a few minutes.');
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

    // One generation per audit+variant at a time: concurrent first views share it.
    const key = `${data.audit.id}:${variant}`;
    let brief: AiBrief;
    try {
      let job = inflight.get(key);
      if (!job) {
        job = (async () => generateBrief(data, await loadCaptureInsights(data.audit.id)))();
        inflight.set(key, job);
        void job.finally(() => inflight.delete(key)).catch(() => undefined);
      }
      brief = await job;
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
