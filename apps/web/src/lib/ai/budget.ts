import 'server-only';
import { db } from '../db';

export type AiFeature = 'sales_chat' | 'report_chat' | 'brief';

/**
 * Requests per UTC day to each web AI feature, across all visitors (SR-08). The per-IP limits
 * stop one visitor; this stops many visitors (or one with many IPs) from using up the free AI
 * quota that the audits also need. The report brief is cached per audit, so only new briefs count.
 */
export const AI_DAILY_LIMITS: Record<AiFeature, number> = {
  sales_chat: 200,
  report_chat: 400,
  brief: 150,
};

/** The UTC calendar day a request is counted against, as YYYY-MM-DD. */
export function aiUsageDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Pure rule: `count` already includes this request. */
export function withinAiBudget(feature: AiFeature, count: number): boolean {
  return count <= AI_DAILY_LIMITS[feature];
}

/**
 * Count one request and say whether it may call the AI provider. Requests over the budget are
 * still counted (the count shows demand). If the counter itself fails the request is allowed:
 * the assistants are optional, the per-IP limits still apply, and a database hiccup must not
 * turn into an outage of the chat.
 */
export async function takeAiBudget(feature: AiFeature, now: Date = new Date()): Promise<boolean> {
  const day = aiUsageDay(now);
  try {
    const rows = await db().$queryRaw<Array<{ count: number }>>`
      INSERT INTO "AiUsage" ("day", "feature", "count") VALUES (${day}::date, ${feature}, 1)
      ON CONFLICT ("day", "feature") DO UPDATE SET "count" = "AiUsage"."count" + 1
      RETURNING "count"`;
    const count = Number(rows[0]?.count ?? 0);
    if (count === AI_DAILY_LIMITS[feature] + 1)
      console.warn(`[ai] daily budget reached for ${feature} (${AI_DAILY_LIMITS[feature]})`);
    return withinAiBudget(feature, count);
  } catch (e) {
    console.error('[ai] usage counter failed', (e as Error).message);
    return true;
  }
}
