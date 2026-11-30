import { convertToModelMessages, streamText, type UIMessage } from 'ai';
import { z } from 'zod';
import { reportContext } from '@/lib/ai/brief';
import { primaryModel } from '@/lib/ai/provider';
import { CRO_RULES } from '@/lib/ai/rules';
import { loadCaptureInsights } from '@/lib/audience';
import { allowRequest } from '@/lib/memory-rate-limit';
import { loadReport } from '@/lib/report';
import { apiError, ipHashFor } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({
  messages: z.array(z.any()).min(1).max(40),
  auditId: z.string().min(1).max(64).optional(),
  shareToken: z.string().min(1).max(128).optional(),
});

/**
 * POST /api/ai/chat/report — the report assistant. Answers questions about one report using
 * only what this viewer may see (free reports: top issues only; never fix steps).
 */
export async function POST(req: Request): Promise<Response> {
  const m = primaryModel();
  if (!m) return apiError(409, 'AI_DISABLED', 'The AI assistant is not available yet.');
  if (!allowRequest(`chat-report:${ipHashFor(req) ?? 'anon'}`, 30, 10 * 60 * 1000))
    return apiError(429, 'RATE_LIMITED', 'Too many messages. Please wait a few minutes.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.auditId && !parsed.data.shareToken))
    return apiError(400, 'INVALID_INPUT', 'Invalid request.');
  const { auditId, shareToken } = parsed.data;
  const data = await loadReport(auditId ? { auditId } : { shareToken: shareToken as string });
  if (!data || data.audit.status !== 'done') return apiError(404, 'NOT_FOUND', 'Report not found.');

  const messages = (parsed.data.messages as UIMessage[]).slice(-12);
  const context = reportContext(data, await loadCaptureInsights(data.audit.id));
  const result = streamText({
    model: m.model,
    system: `${CRO_RULES}

You are the StoreLens report assistant for ${data.store.domain}. Answer the owner's questions about their audit using only this data. If they ask how to implement a fix, explain what and why, then offer StoreLens's Shopify CRO developer (they can use the "Get this fixed" form in the report).${
      data.gated || data.limited
        ? ' This is a free report: if they ask about issues or scores that are not listed, say the full report (paid plan) covers them.'
        : ''
    }

Audit data:
${context}`,
    messages: await convertToModelMessages(messages),
    maxOutputTokens: 700,
  });
  return result.toUIMessageStreamResponse();
}
