import 'server-only';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import type { CaptureInsights } from '../audience';
import type { ReportData } from '../report-data';
import { withFallback } from './provider';
import { CRO_RULES } from './rules';

export const AiBriefSchema = z.object({
  headline: z.string().max(200).describe('One sentence: the single biggest conversion problem.'),
  summary: z
    .string()
    .max(900)
    .describe('2–4 sentences on how the store converts today, grounded in the findings.'),
  priorities: z
    .array(
      z.object({
        title: z.string().max(140),
        why: z.string().max(400).describe('Why it costs sales, in plain language.'),
        where: z.string().max(140).describe('Page or area, e.g. "Product page, mobile".'),
        impact: z.enum(['high', 'medium', 'low']),
      }),
    )
    .min(1)
    .max(5),
  marketNotes: z
    .array(z.string().max(300))
    .max(3)
    .describe('What matters for shoppers in the target market (labelled as market practice).'),
  nextStep: z.string().max(300),
});
export type AiBrief = z.infer<typeof AiBriefSchema>;

/** Compact, factual context for the model — only what this viewer may see; no fix steps. */
export function reportContext(data: ReportData, insights: CaptureInsights | null): string {
  const m = insights?.markets;
  const lines = [
    `Store: ${data.store.domain} (platform: ${data.store.platform}${data.store.themeName ? `, theme: ${data.store.themeName}` : ''})`,
    `Target market: ${m?.market ? `${m.market.name} — ${m.basis ?? ''}` : 'not specified'}`,
    m?.market
      ? `Local payment methods: ${m.payments.map((p) => `${p.name} ${p.seen ? '(seen)' : '(not seen on the captured pages)'}`).join('; ')}`
      : '',
    `Overall score: ${data.audit.overallScore ?? 'n/a'}/100. Checks: ${data.counts.fail} failing, ${data.counts.warning} warnings, ${data.counts.pass} passing, ${data.counts.notDetectable} not verifiable.`,
    data.categoryScores
      ? `Category scores: ${Object.entries(
          data.categoryScores as Record<string, { score: number | null } | null>,
        )
          .map(([k, v]) => `${k} ${v?.score ?? 'n/a'}`)
          .join(', ')}`
      : '',
    'Findings (most important first):',
    ...data.findings
      .filter((f) => f.status === 'fail' || f.status === 'warning')
      .slice(0, 15)
      .map(
        (f, i) =>
          `${i + 1}. [${f.status}, impact ${f.impact}/5, effort ${f.effort}/5, ${f.category}, ${f.pageType}/${f.device}] ${f.personalizedTitle ?? f.title} — ${f.summary ?? ''} Why: ${f.personalizedWhy ?? f.whyItMatters} What to change: ${f.fixGuide.what}`,
      ),
  ];
  if (data.hiddenCount > 0)
    lines.push(`(${data.hiddenCount} more issues exist but are not shown on this plan.)`);
  return lines.filter(Boolean).join('\n');
}

export async function generateBrief(
  data: ReportData,
  insights: CaptureInsights | null,
): Promise<AiBrief> {
  const context = reportContext(data, insights);
  return withFallback(async ({ model, abortSignal }) => {
    const { output } = await generateText({
      model,
      output: Output.object({ schema: AiBriefSchema }),
      system: `${CRO_RULES}\n\nYou are the StoreLens CRO analyst. Write a brief for the store owner based only on the audit data.`,
      prompt: `Audit data:\n${context}\n\nWrite the CRO brief. Priorities must come from the findings above, in order of revenue impact. The next step should invite the owner to have StoreLens's Shopify CRO developer fix the top priorities.`,
      maxRetries: 0,
      abortSignal,
    });
    return AiBriefSchema.parse(output);
  });
}
