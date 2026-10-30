import { z } from 'zod';
import type { EvaluatedFinding } from '@storelens/checks';
import type { FixGuideVars } from '@storelens/shared';
import type { Logger } from 'pino';
import type { LlmClient } from './client.js';
import { loadPrompt, PERSONALIZE_PROMPT_VERSION, SYSTEM_PROMPT_VERSION } from './prompts.js';

export const PersonalizationSchema = z.object({
  items: z
    .array(
      z.object({
        checkId: z.string().min(1).max(80),
        title: z.string().min(1).max(90),
        why: z.string().min(1).max(240),
      }),
    )
    .max(40),
});

export interface PersonalizeInput {
  client: LlmClient;
  model: string;
  findings: EvaluatedFinding[];
  vars: FixGuideVars;
  log: Logger;
  /** Max findings to personalize (fail/warning only, by priority). */
  limit?: number;
}

/**
 * Step 9 (LLM part, ADR-006): one batched call on the fast model that writes a personalized
 * title and "why it matters for your store" per actionable finding. Steps are never touched.
 * Output is validated, filtered to known checkIds, and any failure simply yields no
 * personalization (templates remain).
 */
export async function personalizeFindings(
  input: PersonalizeInput,
): Promise<Map<string, { title: string; why: string }>> {
  const out = new Map<string, { title: string; why: string }>();
  const actionable = input.findings
    .filter((f) => f.status === 'fail' || f.status === 'warning')
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, input.limit ?? 25);
  if (actionable.length === 0) return out;

  const facts = Object.entries(input.vars)
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n');
  const list = actionable
    .map((f) => {
      const notes = f.evidence
        .slice(0, 3)
        .map((e) => `  • ${e.note}`)
        .join('\n');
      return `checkId: ${f.check.id}\nstatus: ${f.status}\ngeneric title: ${f.check.title}\ngeneric why: ${f.check.whyItMatters}\n${f.summary ? `summary: ${f.summary}\n` : ''}evidence:\n${notes}`;
    })
    .join('\n\n');

  const user = `${loadPrompt('personalize', PERSONALIZE_PROMPT_VERSION)}\n\nStore facts (the only facts you may use):\n${facts || '- (none)'}\n\nFindings:\n\n${list}`;

  const res = await input.client.callStructured({
    promptName: 'personalize',
    promptVersion: PERSONALIZE_PROMPT_VERSION,
    system: loadPrompt('system', SYSTEM_PROMPT_VERSION),
    user,
    images: [],
    schema: PersonalizationSchema,
    model: input.model,
    maxTokens: 4_000,
    effort: 'low',
  });
  if (!res.ok) {
    input.log.info({ reason: res.reason }, 'personalization skipped');
    return out;
  }
  const known = new Set(actionable.map((f) => f.check.id));
  for (const item of res.output.items) {
    if (known.has(item.checkId) && !out.has(item.checkId))
      out.set(item.checkId, { title: item.title.trim(), why: item.why.trim() });
  }
  return out;
}
