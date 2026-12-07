import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHECKS, CheckContext, runDeterministicChecks } from '@storelens/checks';
import { captureFixture, homePage, SHOPIFY_PLATFORM } from '@storelens/checks/testing';
import { createPrismaClient, syncCheckDefinitions, type PrismaClient } from '@storelens/db';
import { computeCategoryScores } from '@storelens/shared';
import { PrismaAuditRepository } from '../../src/pipeline/repository';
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

    await repo.markStarted(audit.id, 'job-1');
    await repo.updateProgress(audit.id, {
      status: 'crawling',
      progress: 5,
      steps: [{ key: 'validate_url', label: 'x', status: 'done' }],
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

    await repo.persistResults({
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
    });

    const saved = await prisma.audit.findUniqueOrThrow({
      where: { id: audit.id },
      include: { findings: true, pages: true, store: true },
    });
    expect(saved.status).toBe('done');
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
    await repo.markFailed({
      auditId: audit.id,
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
