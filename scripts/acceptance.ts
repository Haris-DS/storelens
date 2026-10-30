/**
 * Phase 1 acceptance run (PRD §6): audit a list of real Shopify stores and report
 * success rate, duration, score and LLM cost per audit.
 *
 *   pnpm --filter @storelens/scripts acceptance stores.txt
 *
 * stores.txt: one store URL per line (# comments allowed). Requires a running worker.
 * Pass criteria: ≥ 90% done, every audit < 180s, no INTERNAL errors.
 */
import { readFileSync } from 'node:fs';
import { normalizeStoreUrl } from '@storelens/shared';
import { randomToken } from '@storelens/shared/server';
import { auditQueue, prisma, sleep } from './lib';

const file = process.argv[2];
if (!file) {
  console.error('usage: acceptance <file-with-store-urls>');
  process.exit(1);
}
const urls = readFileSync(file, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

const db = prisma();
const q = auditQueue();
try {
  const ids: Array<{ url: string; id: string }> = [];
  for (const raw of urls) {
    const n = normalizeStoreUrl(raw);
    const store = await db.store.upsert({
      where: { domain: n.domain },
      create: { url: n.url, domain: n.domain },
      update: { url: n.url },
    });
    const audit = await db.audit.create({
      data: { storeId: store.id, shareToken: randomToken(24), steps: [] },
    });
    await q.queue.add('audit', { auditId: audit.id }, { jobId: `audit-${audit.id}` });
    ids.push({ url: n.url, id: audit.id });
    console.log(`queued ${n.url} → ${audit.id}`);
  }

  const deadline = Date.now() + 20 * 60_000;
  const pending = new Set(ids.map((i) => i.id));
  while (pending.size > 0 && Date.now() < deadline) {
    await sleep(5_000);
    const rows = await db.audit.findMany({
      where: { id: { in: [...pending] } },
      select: { id: true, status: true },
    });
    for (const r of rows) if (r.status === 'done' || r.status === 'failed') pending.delete(r.id);
    process.stdout.write(`\r${ids.length - pending.size}/${ids.length} finished   `);
  }
  console.log('');

  const results = await db.audit.findMany({
    where: { id: { in: ids.map((i) => i.id) } },
    include: {
      store: true,
      _count: { select: { findings: { where: { status: { not: 'not_detectable' } } } } },
    },
  });
  const rows = results.map((a) => {
    const seconds =
      a.startedAt && a.finishedAt
        ? Math.round((a.finishedAt.getTime() - a.startedAt.getTime()) / 1000)
        : null;
    return {
      store: a.store.domain,
      status: a.status,
      error: a.errorCode ?? '',
      seconds,
      score: a.overallScore ?? '',
      findings: a._count.findings,
      llmCents: Number(a.llmCostCents.toFixed(2)),
      theme: a.store.themeName ?? '',
    };
  });
  console.table(rows);

  const done = rows.filter((r) => r.status === 'done').length;
  const slow = rows.filter((r) => (r.seconds ?? 0) > 180).length;
  const internal = rows.filter((r) => r.error === 'INTERNAL').length;
  const rate = rows.length ? Math.round((done / rows.length) * 100) : 0;
  console.log(
    `\nSuccess: ${done}/${rows.length} (${rate}%) · over 180s: ${slow} · INTERNAL errors: ${internal}`,
  );
  const pass = rate >= 90 && slow === 0 && internal === 0;
  console.log(pass ? 'ACCEPTANCE: PASS' : 'ACCEPTANCE: FAIL');
  process.exitCode = pass ? 0 : 2;
} finally {
  await q.close();
  await db.$disconnect();
}
