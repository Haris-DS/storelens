/**
 * Enqueue an audit from the command line (bypasses captcha/rate limit — operator use only).
 *   pnpm --filter @storelens/scripts run-audit https://example-store.com [--wait]
 */
import { normalizeStoreUrl } from '@storelens/shared';
import { randomToken } from '@storelens/shared/server';
import { auditQueue, prisma, sleep } from './lib';

const [, , rawUrl, ...flags] = process.argv;
if (!rawUrl) {
  console.error('usage: run-audit <store-url> [--wait]');
  process.exit(1);
}
const wait = flags.includes('--wait');
const normalized = normalizeStoreUrl(rawUrl);

const db = prisma();
const q = auditQueue();
try {
  const store = await db.store.upsert({
    where: { domain: normalized.domain },
    create: { url: normalized.url, domain: normalized.domain },
    update: { url: normalized.url },
  });
  const audit = await db.audit.create({
    data: { storeId: store.id, shareToken: randomToken(24), steps: [] },
  });
  const job = await q.queue.add('audit', { auditId: audit.id }, { jobId: `audit:${audit.id}` });
  await db.audit.update({ where: { id: audit.id }, data: { jobId: job.id ?? null } });
  console.log(`queued audit ${audit.id} for ${normalized.url} (job ${job.id})`);

  if (wait) {
    for (;;) {
      await sleep(3_000);
      const a = await db.audit.findUniqueOrThrow({ where: { id: audit.id } });
      process.stdout.write(`\r${a.status} ${a.progress}%   `);
      if (a.status === 'done' || a.status === 'failed') {
        console.log(
          `\n${a.status}${a.errorCode ? ` (${a.errorCode})` : ''} score=${a.overallScore ?? '—'} llmCost=${a.llmCostCents.toFixed(2)}¢`,
        );
        break;
      }
    }
  }
} finally {
  await q.close();
  await db.$disconnect();
}
