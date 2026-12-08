/**
 * Engine verification harness: runs the real audit pipeline (Playwright capture, PageSpeed
 * Insights, every registered check, scoring) against live stores WITHOUT a database, queue or
 * cloud storage, and writes one JSON report per store plus a per-check summary.
 *
 *   pnpm --filter @storelens/worker verify:stores -- https://store-a.com https://store-b.com
 *
 * Output goes to $VERIFY_OUT (default ./.verify). Nothing is written to the production DB.
 * Set PAGESPEED_API_KEY for reliable PSI quota; without it Google allows a few anonymous calls.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
// Type-only import: erased at runtime, so it does not load the env module early.
import type { AuditRepository, PersistInput } from '../src/pipeline/repository';

const OUT = path.resolve(process.env.VERIFY_OUT ?? '.verify');

// Minimal, secret-free environment. Must be set before the worker's env module is imported.
Object.assign(process.env, {
  NODE_ENV: 'development',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  DATABASE_URL: 'postgresql://unused@localhost/unused',
  LLM_PROVIDER: 'mock',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: path.join(OUT, 'storage'),
});

const { getEnv } = await import('../src/env');
const { runAudit } = await import('../src/pipeline/run-audit');
const { ALL_CHECKS } = await import('@storelens/checks');
const { buildSiteSignals } = await import('@storelens/analytics');
const { findingBasis, normalizeStoreUrl } = await import('@storelens/shared');
type Repo = AuditRepository;
type Persist = PersistInput;

interface StoreReport {
  url: string;
  status: 'done' | 'failed';
  errorCode?: string;
  durationMs: number;
  overallScore?: number | null;
  categoryScores?: Persist['categoryScores'];
  pages?: Array<{ pageType: string; device: string; url: string; scoped: boolean }>;
  psi?: unknown;
  apps?: string[];
  findings?: Array<{
    id: string;
    status: string;
    confidence: number;
    basis: string;
    summary: string | null;
    error?: string;
  }>;
  signals?: unknown;
}

async function auditStore(url: string): Promise<StoreReport> {
  const auditId = randomUUID();
  let persisted: Persist | undefined;
  let failure: string | undefined;
  const repo: Repo = {
    async load() {
      return {
        id: auditId,
        storeId: 'verify',
        // Same as production: the store is the origin; a pasted page is kept as entryUrl.
        storeUrl: normalizeStoreUrl(url).url,
        storeDomain: normalizeStoreUrl(url).domain,
        entryUrl: normalizeStoreUrl(url).entryUrl,
        status: 'queued',
        errorCode: null,
        userId: null,
        notifyEmail: null,
        shareToken: 'verify',
      };
    },
    async markStarted() {},
    async updateProgress() {},
    async persistResults(input) {
      persisted = input;
    },
    async markFailed(input) {
      failure = `${input.code}: ${input.message}`;
    },
  };

  const started = Date.now();
  const outcome = await runAudit({ auditId, jobId: undefined, env: getEnv(), repo });
  const report: StoreReport = {
    url,
    status: outcome.status,
    errorCode: outcome.errorCode ?? failure,
    durationMs: Date.now() - started,
  };
  if (!persisted) return report;

  report.overallScore = persisted.overallScore;
  report.categoryScores = persisted.categoryScores;
  report.pages = persisted.captures.map((c) => ({
    pageType: c.pageType,
    device: c.device,
    url: c.url,
    scoped: c.scope !== undefined,
  }));
  report.psi = persisted.psi;
  report.apps = persisted.platform.detectedApps.map((a) => `${a.name} (${a.category})`);
  report.findings = persisted.findings.map((f) => ({
    id: f.check.id,
    status: f.status,
    confidence: f.confidence,
    basis: f.status === 'not_detectable' ? 'n/a' : findingBasis(f.confidence),
    summary: f.summary,
    ...(f.error ? { error: f.error } : {}),
  }));
  report.signals = buildSiteSignals(
    persisted.captures.map((c) => ({
      pageType: c.pageType,
      url: c.url,
      title: c.dom.title ?? null,
      html: c.dom.html ?? null,
      lang: c.dom.lang ?? null,
      headings: c.dom.headings ?? [],
      jsonLd: c.dom.jsonLd ?? [],
      scriptHosts: c.dom.scriptHosts ?? [],
      scriptSrcs: c.dom.scriptSrcs ?? [],
      images: c.dom.elements
        .filter((e) => e.tag === 'img' && e.visible)
        .map((e) => ({ alt: e.alt ?? null })),
    })),
  );
  return report;
}

const urls = process.argv.slice(2).filter((a) => a.startsWith('http'));
if (urls.length === 0) {
  console.error('Usage: verify-stores <https://store> [...]');
  process.exit(1);
}
await mkdir(OUT, { recursive: true });

const reports: StoreReport[] = [];
for (const url of urls) {
  console.log(`\n▶ ${url}`);
  const r = await auditStore(url);
  reports.push(r);
  await writeFile(
    path.join(OUT, `${new URL(url).hostname}${new URL(url).pathname.replace(/\W+/g, '_')}.json`),
    JSON.stringify(r, null, 2),
  );
  console.log(
    `  ${r.status}${r.errorCode ? ` (${r.errorCode})` : ''} in ${Math.round(r.durationMs / 1000)}s` +
      (r.findings ? ` · score ${r.overallScore ?? '—'} · ${r.findings.length} findings` : ''),
  );
}

// Per-check matrix: how each check resolved across stores.
const matrix = ALL_CHECKS.map((c) => {
  const row: Record<string, string> = { check: c.id };
  for (const r of reports) {
    const f = r.findings?.find((x) => x.id === c.id);
    row[new URL(r.url).hostname + new URL(r.url).pathname.replace(/\/$/, '')] = f
      ? `${f.status}${f.basis === 'inferred' ? '*' : ''}${f.error ? '!' : ''}`
      : 'missing';
  }
  return row;
});
await writeFile(path.join(OUT, 'matrix.json'), JSON.stringify(matrix, null, 2));
console.table(matrix);
console.log('* = inferred (Likely — please verify), ! = check threw an error');
process.exit(0);
