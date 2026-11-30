import { convertToModelMessages, generateText, isStepCount, tool, type UIMessage } from 'ai';
import { z } from 'zod';
import { MARKET_REGIONS } from '@storelens/analytics/markets';
import { aiConfigured, withFallback } from '@/lib/ai/provider';
import { chatTextResponse, sanitizeChatMessages } from '@/lib/ai/respond';
import { CRO_RULES } from '@/lib/ai/rules';
import { formatPrice, getPlans } from '@/lib/billing';
import { db } from '@/lib/db';
import { sendLeadNotification } from '@/lib/email';
import { allowRequest } from '@/lib/memory-rate-limit';
import { apiError, ipHashFor } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({ messages: z.array(z.any()).min(1).max(40) });

/**
 * POST /api/ai/chat/sales — the website assistant. Explains StoreLens, recommends a plan from
 * the real (admin-managed) prices, points visitors to the free audit, and — only with the
 * visitor's consent — saves their contact details as a lead for the CRO team.
 */
export async function POST(req: Request): Promise<Response> {
  if (!aiConfigured())
    return apiError(409, 'AI_DISABLED', 'The AI assistant is not available yet.');
  const ipHash = ipHashFor(req);
  if (!allowRequest(`chat-sales:${ipHash ?? 'anon'}`, 30, 10 * 60 * 1000))
    return apiError(429, 'RATE_LIMITED', 'Too many messages. Please wait a few minutes.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(400, 'INVALID_INPUT', 'Invalid request.');

  const plans = await getPlans(true);
  const planText = plans
    .map(
      (p) =>
        `- ${p.name} (${p.tagline}): ${formatPrice(p.priceMonthlyCents, p.currency) ?? 'price coming soon'}/month${p.priceYearlyCents ? `, ${formatPrice(p.priceYearlyCents, p.currency)}/year` : ''}. Includes: ${p.highlights.join('; ')}`,
    )
    .join('\n');
  const markets = MARKET_REGIONS.map(
    (r) => `${r.region}: ${r.markets.map((x) => x.name).join(', ')}`,
  ).join('\n');

  let leadSaved = false;
  const system = `${CRO_RULES}

You are the StoreLens website assistant. Help Shopify store owners understand how StoreLens finds what is costing them sales, and guide them to the next step.
What StoreLens does: an evidence-based CRO audit of a Shopify store in about 2 minutes (CRO, UX, performance, SEO, analytics, trust), tailored to the market the store sells to; every issue comes with screenshot evidence and is ranked by impact. Owners can connect Shopify to see real revenue and orders. A free audit shows the overall score, three lens scores and the top 3 issues; paid plans show everything. StoreLens's Shopify developer and CRO specialist can implement the fixes and measure the result.
How to start: the visitor enters their store URL and market in the form at the top of the home page (/#audit) and clicks "Run free audit". You cannot run the audit yourself.
Plans (from the live pricing page):
${planText || '- Pricing is being finalised.'}
Markets with tailored advice:
${markets}
Lead capture: if the visitor wants help, a quote, or to have fixes done, ask for their name and email (phone and store URL are optional) and ask for consent to be contacted. Only call saveLead after they have given their details AND agreed to be contacted. Never ask for passwords or payment details.`;
  const cleaned = sanitizeChatMessages(parsed.data.messages) as UIMessage[];
  if (!cleaned.length || cleaned[cleaned.length - 1]?.role !== 'user')
    return apiError(400, 'INVALID_INPUT', 'Send a message.');
  const modelMessages = await convertToModelMessages(cleaned);
  const tools = {
    saveLead: tool({
      description:
        "Save the visitor's contact details for the StoreLens CRO team after they agreed to be contacted.",
      inputSchema: z.object({
        name: z.string().min(1).max(120),
        email: z.email().max(254),
        phone: z.string().max(40).optional(),
        storeUrl: z.string().max(300).optional(),
        market: z.string().max(60).optional(),
        need: z.string().max(600).describe('What they want help with, in their words.'),
        consent: z.literal(true).describe('The visitor explicitly agreed to be contacted.'),
      }),
      execute: async (lead) => {
        // A fallback model may repeat the call: save each conversation's lead once.
        if (leadSaved) return { saved: true };
        const prisma = db();
        if (ipHash) {
          const recent = await prisma.lead.count({
            where: { ipHash, createdAt: { gte: new Date(Date.now() - 86_400_000) } },
          });
          if (recent >= 5) return { saved: false, reason: 'Too many requests today.' };
        }
        const message = [
          `Via AI chat. Need: ${lead.need}`,
          lead.storeUrl ? `Store: ${lead.storeUrl}` : '',
          lead.market ? `Market: ${lead.market}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        const row = await prisma.lead.create({
          data: {
            name: lead.name,
            email: lead.email,
            phone: lead.phone ?? null,
            message,
            source: 'ai-chat',
            ipHash,
          },
        });
        const notified = await sendLeadNotification({
          leadId: row.id,
          name: row.name,
          email: row.email,
          phone: row.phone,
          budgetRange: null,
          message,
          storeDomain: lead.storeUrl ?? null,
          auditId: null,
          overallScore: null,
        }).catch(() => false);
        if (notified)
          await prisma.lead.update({ where: { id: row.id }, data: { notifiedAt: new Date() } });
        leadSaved = true;
        return { saved: true };
      },
    }),
  };
  try {
    const { text } = await withFallback(({ model, abortSignal }) =>
      generateText({
        model,
        system,
        messages: modelMessages,
        tools,
        stopWhen: isStepCount(3),
        maxOutputTokens: 600,
        maxRetries: 0,
        abortSignal,
      }),
    );
    return chatTextResponse(
      leadSaved ? `${text}\n\n✓ Your details were sent to the StoreLens CRO team.` : text,
    );
  } catch (e) {
    console.error('[ai] sales chat failed', (e as Error).message);
    return apiError(503, 'AI_BUSY', 'The assistant is busy. Please try again in a minute.');
  }
}
