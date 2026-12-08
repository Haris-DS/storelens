import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHECKS, CheckContext, runDeterministicChecks } from '@storelens/checks';
import { captureFixture, homePage, SHOPIFY_PLATFORM } from '@storelens/checks/testing';
import { createPrismaClient, syncCheckDefinitions, type PrismaClient } from '@storelens/db';
import { AUDIT_QUEUE, computeCategoryScores, type AuditStep } from '@storelens/shared';
import { PrismaAuditRepository, type PersistInput } from '../../src/pipeline/repository';
import { runRetentionCleanup } from '../../src/jobs/maintenance';
import type { Env } from '../../src/env';
import { LocalStorage } from '../../src/services/storage';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Database-backed tests. They run only when TEST_DATABASE_URL points at a migrated Postgres
 * (CI provides one via a service container; locally: docker compose up + prisma migrate deploy).
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PrismaAuditRepository (Postgres)', () => {
  let prisma: PrismaClient;
  let dir: string;

  beforeAll(async () => {
    prisma = createPrismaClient({ connectionString: url ?? '', maxConnections: 2 });
    await syncCheckDefinitions(
      prisma,
      ALL_CHECKS.map((c) => c.meta),
    );
    dir = await mkdtemp(path.join(os.tmpdir(), 'storelens-db-'));
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await rm(dir, { recursive: true, force: true });
  });

  it('persists results, loads audits and cleans up expired anonymous audits', async () => {
    const domain = `test-${Date.now()}.example.com`;
    const store = await prisma.store.create({ data: { url: `https://${domain}`, domain } });
    const audit = await prisma.audit.create({
      data: {
        storeId: store.id,
        shareToken: `tok-${Date.now()}`,
        ipHash: 'h',
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const repo = new PrismaAuditRepository(prisma);
    const loaded = await repo.load(audit.id);
    expect(loaded).toMatchObject({
      id: audit.id,
      storeUrl: `https://${domain}`,
      storeDomain: domain,
      status: 'queued',
    });

    expect(await repo.claim(audit.id, 'job-1', Date.now())).toEqual({ ok: true, run: 1 });
    await repo.updateProgress(audit.id, {
      status: 'crawling',
      progress: 5,
      steps: [{ key: 'validate_url', label: 'x', status: 'done' }],
      run: 1,
    });

    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const ctx = new CheckContext({
      store: { url: `https://${domain}`, domain, hostname: domain },
      platform: SHOPIFY_PLATFORM,
      pages: [home],
      psi: null,
      vars: {},
    });
    const { findings } = runDeterministicChecks(ALL_CHECKS, ctx);
    const categoryScores = computeCategoryScores(
      findings.map((f) => ({ category: f.check.category, status: f.status, impact: f.impact })),
    );

    const finalSteps: AuditStep[] = [{ key: 'persist', label: 'x', status: 'done' }];
    const persisted = await repo.persistResults({
      audit: loaded!,
      platform: SHOPIFY_PLATFORM,
      captures: [home],
      captureKeys: ['k1'],
      findings,
      categoryScores,
      overallScore: 55,
      psi: null,
      isLimited: false,
      llmCostCents: 1.25,
      apiCostCents: 0,
      personalization: new Map([[findings[0]!.check.id, { title: 'T', why: 'W' }]]),
      steps: finalSteps,
    });
    expect(persisted).toBe(true);

    const saved = await prisma.audit.findUniqueOrThrow({
      where: { id: audit.id },
      include: { findings: true, pages: true, store: true },
    });
    expect(saved.status).toBe('done');
    expect(saved.progress).toBe(100);
    expect(saved.steps).toEqual(finalSteps);
    expect(saved.attempts).toBe(1);
    expect(saved.overallScore).toBe(55);
    expect(saved.llmCostCents).toBe(1.25);
    expect(saved.pages).toHaveLength(1);
    expect(saved.findings).toHaveLength(findings.length);
    expect(saved.findings.find((f) => f.checkId === findings[0]!.check.id)?.personalizedTitle).toBe(
      'T',
    );
    expect(saved.store.platform).toBe('shopify');
    expect(saved.store.themeName).toBe('Dawn');

    // Retention: the audit is anonymous and expired. Report mode (the default) only counts it…
    const env = { STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: dir } as Env;
    const report = await runRetentionCleanup({
      prisma,
      env,
      storage: new LocalStorage(dir, undefined),
    });
    expect(report.mode).toBe('report');
    expect(report.expiredAudits).toBeGreaterThanOrEqual(1);
    expect(await prisma.audit.findUnique({ where: { id: audit.id } })).not.toBeNull();
    // …delete mode removes it with its store (no org, no audits, no merchant data).
    const result = await runRetentionCleanup({
      prisma,
      env,
      mode: 'delete',
      storage: new LocalStorage(dir, undefined),
    });
    expect(result.deletedAudits).toBeGreaterThanOrEqual(1);
    expect(await prisma.audit.findUnique({ where: { id: audit.id } })).toBeNull();
    expect(await prisma.store.findUnique({ where: { id: store.id } })).toBeNull();
  });

  it('records failures with code and steps', async () => {
    const domain = `fail-${Date.now()}.example.com`;
    const store = await prisma.store.create({ data: { url: `https://${domain}`, domain } });
    const audit = await prisma.audit.create({
      data: { storeId: store.id, shareToken: `tok-f-${Date.now()}` },
    });
    const repo = new PrismaAuditRepository(prisma);
    const claim = await repo.claim(audit.id, 'job-f', Date.now());
    if (!claim.ok) throw new Error('claim failed');
    await repo.markFailed({
      auditId: audit.id,
      run: claim.run,
      code: 'BOT_PROTECTED',
      message: 'challenge',
      steps: [],
      llmCostCents: 0,
    });
    const saved = await prisma.audit.findUniqueOrThrow({ where: { id: audit.id } });
    expect(saved).toMatchObject({
      status: 'failed',
      errorCode: 'BOT_PROTECTED',
      errorMessage: 'challenge',
    });
    await prisma.audit.delete({ where: { id: audit.id } });
    await prisma.store.delete({ where: { id: store.id } });
  });

  /** A queued audit for a fresh store, created `ageMs` ago. */
  async function queuedAudit(label: string, ageMs = 0, data: { attempts?: number } = {}) {
    const domain = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.example.com`;
    const store = await prisma.store.create({ data: { url: `https://${domain}`, domain } });
    const audit = await prisma.audit.create({
      data: {
        storeId: store.id,
        shareToken: `tok-${label}-${Date.now()}-${Math.random()}`,
        createdAt: new Date(Date.now() - ageMs),
        ...data,
      },
    });
    return { store, audit };
  }

  async function resultFor(repo: PrismaAuditRepository, auditId: string): Promise<PersistInput> {
    const loaded = await repo.load(auditId);
    if (!loaded) throw new Error('audit missing');
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const ctx = new CheckContext({
      store: { url: loaded.storeUrl, domain: loaded.storeDomain, hostname: loaded.storeDomain },
      platform: SHOPIFY_PLATFORM,
      pages: [home],
      psi: null,
      vars: {},
    });
    const { findings } = runDeterministicChecks(ALL_CHECKS, ctx);
    return {
      audit: loaded,
      platform: SHOPIFY_PLATFORM,
      captures: [home],
      captureKeys: ['k1'],
      findings,
      categoryScores: computeCategoryScores(
        findings.map((f) => ({ category: f.check.category, status: f.status, impact: f.impact })),
      ),
      overallScore: 61,
      psi: null,
      isLimited: false,
      llmCostCents: 0.5,
      apiCostCents: 0,
      personalization: new Map(),
      steps: [{ key: 'persist', label: 'x', status: 'done' }],
    };
  }

  it('keeps one result set when the same audit runs twice', async () => {
    const { store, audit } = await queuedAudit('twice');
    const repo = new PrismaAuditRepository(prisma);
    // Delivered twice: a worker lost its lock while still running and BullMQ handed the job out
    // again, so both runs claimed the audit.
    const first = await repo.claim(audit.id, 'job-a', Date.now());
    const second = await repo.claim(audit.id, 'job-a', Date.now());
    expect(first).toEqual({ ok: true, run: 1 });
    expect(second).toEqual({ ok: true, run: 2 });

    const result = await resultFor(repo, audit.id);
    // Both finish at the same moment: exactly one save wins.
    const saved = await Promise.all([repo.persistResults(result), repo.persistResults(result)]);
    expect(saved.filter(Boolean)).toHaveLength(1);
    // A late save changes nothing either.
    expect(await repo.persistResults(result)).toBe(false);

    const row = await prisma.audit.findUniqueOrThrow({
      where: { id: audit.id },
      include: { findings: true, pages: true },
    });
    expect(row.status).toBe('done');
    expect(row.pages).toHaveLength(1);
    expect(row.findings).toHaveLength(result.findings.length);
    expect(new Set(row.findings.map((f) => f.checkId)).size).toBe(row.findings.length);
    expect(row.llmCostCents).toBe(0.5);

    // A finished audit cannot be claimed or moved back to running.
    expect(await repo.claim(audit.id, 'job-a', Date.now())).toEqual({
      ok: false,
      reason: 'finished',
    });
    await repo.updateProgress(audit.id, { status: 'analyzing', progress: 70, steps: [], run: 2 });
    expect((await prisma.audit.findUniqueOrThrow({ where: { id: audit.id } })).status).toBe('done');
    await prisma.audit.delete({ where: { id: audit.id } });
    await prisma.store.delete({ where: { id: store.id } });
  });

  it('ignores the writes of a superseded run', async () => {
    const { store, audit } = await queuedAudit('superseded');
    const repo = new PrismaAuditRepository(prisma);
    const old = await repo.claim(audit.id, 'job-b', Date.now() - 1_000);
    const current = await repo.claim(audit.id, 'job-b', Date.now());
    if (!old.ok || !current.ok) throw new Error('claims failed');

    await repo.updateProgress(audit.id, { progress: 55, steps: [], run: old.run });
    await repo.markFailed({
      auditId: audit.id,
      run: old.run,
      code: 'TIMEOUT',
      message: 'old run timed out',
      steps: [],
      llmCostCents: 0,
    });
    await repo.requeue({ auditId: audit.id, run: old.run, llmCostCents: 0 });
    let row = await prisma.audit.findUniqueOrThrow({ where: { id: audit.id } });
    expect(row).toMatchObject({ status: 'crawling', progress: 0, errorCode: null, attempts: 2 });

    // The current run's writes apply.
    await repo.requeue({ auditId: audit.id, run: current.run, llmCostCents: 0.25 });
    row = await prisma.audit.findUniqueOrThrow({ where: { id: audit.id } });
    expect(row).toMatchObject({ status: 'queued', lastHeartbeatAt: null, llmCostCents: 0.25 });
    await prisma.audit.delete({ where: { id: audit.id } });
    await prisma.store.delete({ where: { id: store.id } });
  });

  it('drops the progress and heartbeats of a run that put its audit back in line', async () => {
    const { store, audit } = await queuedAudit('requeued');
    const repo = new PrismaAuditRepository(prisma);
    const claim = await repo.claim(audit.id, 'job-c', Date.now());
    if (!claim.ok) throw new Error('claim failed');
    await repo.requeue({ auditId: audit.id, run: claim.run, llmCostCents: 0 });

    // Late writes from that run (a timed-out pipeline still running in the background).
    await repo.updateProgress(audit.id, {
      status: 'analyzing',
      progress: 70,
      steps: [],
      run: claim.run,
    });
    await repo.heartbeat(audit.id, claim.run);
    expect(await prisma.audit.findUniqueOrThrow({ where: { id: audit.id } })).toMatchObject({
      status: 'queued',
      progress: 0,
      lastHeartbeatAt: null,
      attempts: 1,
    });
    await prisma.audit.delete({ where: { id: audit.id } });
    await prisma.store.delete({ where: { id: store.id } });
  });

  it('claims only active, unexpired audits with runs left, and abandons only dead ones', async () => {
    const repo = new PrismaAuditRepository(prisma);
    const now = Date.now();
    const expired = await queuedAudit('expired', AUDIT_QUEUE.expireAfterMs + 60_000);
    expect(await repo.claim(expired.audit.id, 'j', now)).toEqual({ ok: false, reason: 'expired' });
    const spent = await queuedAudit('spent', 0, { attempts: AUDIT_QUEUE.maxRuns });
    expect(await repo.claim(spent.audit.id, 'j', now)).toEqual({ ok: false, reason: 'max_runs' });
    expect(await repo.claim('no-such-audit', 'j', now)).toEqual({ ok: false, reason: 'missing' });

    // A run with a live heartbeat is never abandoned; once the heartbeat is stale it is.
    const live = await queuedAudit('live');
    expect((await repo.claim(live.audit.id, 'j', now)).ok).toBe(true);
    const abandon = { auditId: live.audit.id, code: 'STALLED' as const, message: 'x' };
    expect(await repo.abandon({ ...abandon, now })).toBe(false);
    expect(
      await repo.abandon({ ...abandon, now: now + AUDIT_QUEUE.heartbeatStaleMs + 1_000 }),
    ).toBe(true);
    expect(await prisma.audit.findUniqueOrThrow({ where: { id: live.audit.id } })).toMatchObject({
      status: 'failed',
      errorCode: 'STALLED',
    });

    for (const { store, audit } of [expired, spent, live]) {
      await prisma.audit.delete({ where: { id: audit.id } });
      await prisma.store.delete({ where: { id: store.id } });
    }
  });

  it('retention keeps leads and stores with merchant data', async () => {
    const domain = `kept-${Date.now()}.example.com`;
    const store = await prisma.store.create({ data: { url: `https://${domain}`, domain } });
    await prisma.storeMetrics.create({
      data: {
        storeId: store.id,
        monthlySessions: 1000,
        conversionRate: 0.02,
        aov: 50,
        currency: 'USD',
      },
    });
    const audit = await prisma.audit.create({
      data: {
        storeId: store.id,
        shareToken: `tok-k-${Date.now()}`,
        expiresAt: new Date(Date.now() - 86_400_000),
      },
    });
    const lead = await prisma.lead.create({
      data: { auditId: audit.id, name: 'Test', email: 'lead@example.com' },
    });
    const env = { STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: dir } as Env;
    await runRetentionCleanup({
      prisma,
      env,
      mode: 'delete',
      storage: new LocalStorage(dir, undefined),
    });
    expect(await prisma.audit.findUnique({ where: { id: audit.id } })).toBeNull();
    expect(await prisma.lead.findUnique({ where: { id: lead.id } })).toMatchObject({
      auditId: null,
    });
    expect(await prisma.store.findUnique({ where: { id: store.id } })).not.toBeNull();
    await prisma.lead.delete({ where: { id: lead.id } });
    await prisma.store.delete({ where: { id: store.id } });
  });
});
