import { convertToModelMessages, generateText, type UIMessage } from 'ai';
import { z } from 'zod';
import { takeAiBudget } from '@/lib/ai/budget';
import { reportContext } from '@/lib/ai/brief';
import { createContactVault, redactChatMessages, REDACTION_NOTE } from '@/lib/ai/contact-redaction';
import { aiConfigured, withFallback } from '@/lib/ai/provider';
import { chatTextResponse, sanitizeChatMessages } from '@/lib/ai/respond';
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
 * only what this viewer may see (free reports: top issues only; never fix steps). Emails and
 * phone numbers in messages are replaced with placeholders before they reach the AI provider.
 */
export async function POST(req: Request): Promise<Response> {
  if (!aiConfigured())
    return apiError(409, 'AI_DISABLED', 'The AI assistant is not available yet.');
  if (!allowRequest(`chat-report:${ipHashFor(req) ?? 'anon'}`, 30, 10 * 60 * 1000))
    return apiError(429, 'RATE_LIMITED', 'Too many messages. Please wait a few minutes.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.auditId && !parsed.data.shareToken))
    return apiError(400, 'INVALID_INPUT', 'Invalid request.');
  const { auditId, shareToken } = parsed.data;
  const data = await loadReport(auditId ? { auditId } : { shareToken: shareToken as string });
  if (!data || data.audit.status !== 'done') return apiError(404, 'NOT_FOUND', 'Report not found.');

  const vault = createContactVault();
  const messages = redactChatMessages(sanitizeChatMessages(parsed.data.messages), vault);
  if (!messages.length || messages[messages.length - 1]?.role !== 'user')
    return apiError(400, 'INVALID_INPUT', 'Send a message.');
  if (!(await takeAiBudget('report_chat')))
    return apiError(
      429,
      'AI_BUDGET',
      'The assistant has reached its limit for today. Please try again tomorrow.',
    );
  const context = reportContext(data, await loadCaptureInsights(data.audit.id));
  const system = `${CRO_RULES}

You are the StoreLens report assistant for ${data.store.domain}. Answer the owner's questions about their audit using only this data. If they ask how to implement a fix, explain what and why, then offer StoreLens's Shopify CRO developer (they can use the "Get this fixed" form in the report).${
    data.gated || data.limited
      ? ' This is a free report: if they ask about issues or scores that are not listed, say the full report (paid plan) covers them.'
      : ''
  }
${REDACTION_NOTE}

Audit data:
${context}`;
  const modelMessages = await convertToModelMessages(messages as UIMessage[]);
  try {
    const { text } = await withFallback(({ model, abortSignal }) =>
      generateText({
        model,
        system,
        messages: modelMessages,
        maxOutputTokens: 700,
        maxRetries: 0,
        abortSignal,
      }),
    );
    return chatTextResponse(vault.restore(text));
  } catch (e) {
    console.error('[ai] report chat failed', (e as Error).message);
    return apiError(503, 'AI_BUSY', 'The assistant is busy. Please try again in a minute.');
  }
}
