import { convertToModelMessages, generateText, isStepCount, tool, type UIMessage } from 'ai';
import { z } from 'zod';
import { MARKET_REGIONS } from '@storelens/analytics/markets';
import { takeAiBudget } from '@/lib/ai/budget';
import { createContactVault, redactChatMessages, REDACTION_NOTE } from '@/lib/ai/contact-redaction';
import { aiConfigured, withFallback } from '@/lib/ai/provider';
import { chatTextResponse, sanitizeChatMessages, type ContactFormData } from '@/lib/ai/respond';
import { CRO_RULES } from '@/lib/ai/rules';
import { formatPrice, getPlans } from '@/lib/billing';
import { allowRequest } from '@/lib/memory-rate-limit';
import { apiError, ipHashFor } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({ messages: z.array(z.any()).min(1).max(40) });

/**
 * POST /api/ai/chat/sales — the website assistant. Explains StoreLens, recommends a plan from
 * the real (admin-managed) prices, points visitors to the free audit, and shows a contact form
 * when they want help. Contact details never go to the AI provider: emails and phone numbers in
 * messages are replaced with placeholders, and the form posts straight to /api/leads.
 */
export async function POST(req: Request): Promise<Response> {
  if (!aiConfigured())
    return apiError(409, 'AI_DISABLED', 'The AI assistant is not available yet.');
  const ipHash = ipHashFor(req);
  if (!allowRequest(`chat-sales:${ipHash ?? 'anon'}`, 30, 10 * 60 * 1000))
    return apiError(429, 'RATE_LIMITED', 'Too many messages. Please wait a few minutes.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(400, 'INVALID_INPUT', 'Invalid request.');
  const vault = createContactVault();
  const cleaned = redactChatMessages(sanitizeChatMessages(parsed.data.messages), vault);
  if (!cleaned.length || cleaned[cleaned.length - 1]?.role !== 'user')
    return apiError(400, 'INVALID_INPUT', 'Send a message.');
  if (!(await takeAiBudget('sales_chat')))
    return apiError(
      429,
      'AI_BUDGET',
      'The assistant has reached its limit for today. Please try again tomorrow, or run a free audit.',
    );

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

  let contactForm: ContactFormData | undefined;
  const system = `${CRO_RULES}

You are the StoreLens website assistant. Help Shopify store owners understand how StoreLens finds what is costing them sales, and guide them to the next step.
What StoreLens does: an evidence-based CRO audit of a Shopify store in about 2 minutes (CRO, UX, performance, SEO, analytics, trust), tailored to the market the store sells to; every issue comes with screenshot evidence and is ranked by impact. Owners can connect Shopify to see real revenue and orders. A free audit shows the overall score, three lens scores and the top 3 issues; paid plans show everything. StoreLens's Shopify developer and CRO specialist can implement the fixes and measure the result.
How to start: the visitor enters their store URL and market in the form at the top of the home page (/#audit) and clicks "Run free audit". You cannot run the audit yourself.
Plans (from the live pricing page):
${planText || '- Pricing is being finalised.'}
Markets with tailored advice:
${markets}
Getting help: if the visitor wants help, a quote, or to have fixes done, call offerContactForm. It shows them a short form below your answer where they enter their own details; tell them it is there. Never ask for passwords or payment details.
${REDACTION_NOTE}`;
  const modelMessages = await convertToModelMessages(cleaned as UIMessage[]);
  const tools = {
    offerContactForm: tool({
      description:
        'Show the visitor a contact form (name, email, optional phone, consent) so the StoreLens CRO team can get in touch. You never see what they enter.',
      inputSchema: z.object({
        need: z
          .string()
          .max(600)
          .describe('What they want help with, in a few words. No names, emails or phone numbers.'),
      }),
      execute: async ({ need }) => {
        contactForm = { need: vault.restore(need).trim().slice(0, 600) };
        return { shown: true };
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
    return chatTextResponse(vault.restore(text), { contactForm });
  } catch (e) {
    console.error('[ai] sales chat failed', (e as Error).message);
    return apiError(503, 'AI_BUSY', 'The assistant is busy. Please try again in a minute.');
  }
}
