import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  packPickerFixtureProduct,
  startFixtureStore,
  type FixtureStore,
} from '@storelens/checks/testing';
import { ALL_CHECKS } from '@storelens/checks';
import type { Env } from '../../src/env';
import {
  MemoryAuditRepository,
  type AuditRecord,
  type ProgressUpdate,
} from '../../src/pipeline/repository';
import { runAudit } from '../../src/pipeline/run-audit';
import { LocalStorage } from '../../src/services/storage';

/**
 * Full pipeline against the local fixture store with no network, no database (memory
 * repository), local storage and the mock LLM provider. PRD §10 "integration test for the
 * pipeline using saved HTML snapshots (no live network in CI)".
 */
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'storelens-pipeline-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

function envFor(appUrl = 'https://storelens.test'): Env {
  return {
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    NEXT_PUBLIC_APP_URL: appUrl,
    DATABASE_URL: 'postgresql://unused',
    DATABASE_POOL_MAX: 1,
    REDIS_URL: 'redis://unused',
    WORKER_CONCURRENCY: 1,
    PORT: 0,
    LLM_PROVIDER: 'mock',
    GROQ_MODEL: 'llama-3.3-70b-versatile',
    GROQ_VISION: false,
    OPENROUTER_MODEL: 'openrouter/free',
    ANTHROPIC_API_KEY: undefined,
    ANTHROPIC_MODEL: 'claude-sonnet-5-5',
    ANTHROPIC_FAST_MODEL: 'claude-haiku-5-5',
    LLM_MAX_COST_CENTS_PER_AUDIT: 10,
    PAGESPEED_API_KEY: undefined,
    STORAGE_DRIVER: 'local',
    STORAGE_BUCKET_URL: undefined,
    STORAGE_BUCKET: 'audit-assets',
    STORAGE_REGION: 'us-east-1',
    STORAGE_ACCESS_KEY: undefined,
    STORAGE_SECRET_KEY: undefined,
    STORAGE_PUBLIC_URL: 'https://assets.test',
    STORAGE_LOCAL_DIR: dir,
    RESEND_API_KEY: undefined,
    EMAIL_FROM: 'StoreLens <reports@example.com>',
    ADMIN_NOTIFY_EMAIL: undefined,
    CRAWLER_USER_AGENT: 'Mozilla/5.0 (compatible; StoreLensBot/1.0; +https://storelens.test/bot)',
    ALLOW_PRIVATE_TARGETS: true,
    SENTRY_DSN: undefined,
    RETENTION_MODE: 'report',
    BROWSER_SANDBOX: true,
  };
}

/**
 * Production rejects IP-literal store URLs, so the fixture is addressed by a hostname that the
 * injected DNS lookup pins to 127.0.0.1 (the orchestrator passes the same pin to Chromium via
 * --host-resolver-rules).
 */
const FIXTURE_HOST = 'fixture-store.com';
function recordFor(store: FixtureStore, id = 'audit_1'): AuditRecord {
  return {
    id,
    storeId: 'store_1',
    storeUrl: `http://${FIXTURE_HOST}:${store.port}`,
    storeDomain: FIXTURE_HOST,
    status: 'queued',
    userId: null,
    notifyEmail: null,
    shareToken: 'share_1',
  };
}

const lookup = async () => ['127.0.0.1'];

describe('runAudit (end-to-end against the fixture store)', () => {
  let store: FixtureStore;
  beforeAll(async () => {
    store = await startFixtureStore({
      cartDrawer: true,
      home: { socialProof: true },
      product: {
        stickyAtc: true,
        ratingNearTitle: true,
        expressPayments: true,
        shippingNote: 'Free shipping over $75',
        returnsNote: 'Free 30-day returns',
      },
      cart: {
        freeShippingBar: true,
        expressCheckout: true,
        totalsNote: 'Free shipping over $75 · Taxes calculated at checkout',
      },
      collection: { filters: true, sort: true, badges: true },
    });
  });
  afterAll(async () => {
    await store.close();
  });

  it('completes with scores, evidence-backed findings for every check, and live progress', async () => {
    const repo = new MemoryAuditRepository(recordFor(store));
    const storage = new LocalStorage(dir, 'https://assets.test');
    const started = Date.now();
    const outcome = await runAudit({
      auditId: 'audit_1',
      jobId: 'job_1',
      env: envFor(),
      repo,
      storage,
      dnsLookup: lookup,
    });
    const elapsed = Date.now() - started;

    expect(outcome.status).toBe('done');
    expect(repo.failure).toBeNull();
    expect(repo.started).toBe(true);
    expect(elapsed).toBeLessThan(170_000);

    const persisted = repo.persisted;
    expect(persisted).not.toBeNull();
    if (!persisted) return;

    // Every registered store check produced exactly one finding (landing-page checks only run
    // when the merchant pasted a page, which this homepage audit did not).
    expect(persisted.findings.map((f) => f.check.id).sort()).toEqual(
      ALL_CHECKS.filter((c) => c.meta.pageType !== 'landing')
        .map((c) => c.id)
        .sort(),
    );
    // No finding without evidence unless not_detectable (PRD acceptance criterion).
    for (const f of persisted.findings) {
      if (f.status !== 'not_detectable') expect(f.evidence.length, f.check.id).toBeGreaterThan(0);
      expect(f.fixGuide.steps.length).toBeGreaterThan(0);
      // Rendered templates contain no leftover placeholders.
      expect(JSON.stringify(f.fixGuide)).not.toMatch(/\{\{/);
    }
    // LLM checks were deferred to the (mock) provider → not_detectable, never guessed.
    expect(
      persisted.findings.find((f) => f.check.id === 'home.value_prop_above_fold')?.status,
    ).toBe('not_detectable');
    // Speed checks without PSI are not_detectable, not failed.
    expect(persisted.findings.find((f) => f.check.id === 'global.lcp_mobile')?.status).toBe(
      'not_detectable',
    );

    // Fixture configuration is reflected in results.
    const byId = new Map(persisted.findings.map((f) => [f.check.id, f]));
    expect(byId.get('pdp.sticky_atc')?.status).toBe('pass');
    expect(byId.get('pdp.reviews_near_title')?.status).toBe('pass');
    expect(byId.get('pdp.express_payments')?.status).toBe('pass');
    expect(byId.get('cart.type')?.status).toBe('pass');
    expect(byId.get('cart.free_shipping_bar')?.status).toBe('pass');
    expect(byId.get('collection.filters_sort')?.status).toBe('pass');
    expect(byId.get('pdp.cross_sell')?.status).toBe('fail');
    expect(byId.get('pdp.bundle_or_volume_discount')?.status).toBe('fail');

    expect(persisted.overallScore).not.toBeNull();
    expect(persisted.categoryScores.product_page.total).toBeGreaterThan(0);
    expect(persisted.isLimited).toBe(false);
    expect(persisted.platform.platform).toBe('shopify');
    expect(persisted.captures.length).toBeGreaterThanOrEqual(8);
    expect(persisted.captureKeys.filter(Boolean).length).toBe(persisted.captures.length);

    // Evidence crops were rendered for element evidence with screenshots.
    const withCrops = persisted.findings.flatMap((f) => f.evidence).filter((e) => e.screenshotUrl);
    expect(withCrops.length).toBeGreaterThan(5);
    expect(withCrops[0]?.screenshotUrl).toMatch(/^https:\/\/assets\.test\/audits\/audit_1\//);

    // Live progress: steps went pending → running → done in order, progress reached 100.
    const last = repo.progress.at(-1);
    expect(last?.progress).toBe(100);
    expect(last?.steps.every((s) => s.status === 'done' || s.status === 'skipped')).toBe(true);
    expect(last?.steps.find((s) => s.key === 'performance')?.status).toBe('skipped');
    expect(repo.progress.some((p) => p.status === 'analyzing')).toBe(true);

    // Store-specific personalization of templates happened deterministically.
    expect(byId.get('pdp.image_count')?.fixGuide.steps[0]).toContain('Everyday Blue Hoodie');
    expect(byId.get('global.lcp_mobile')?.fixGuide.steps.join(' ')).toContain('Dawn');
  }, 180_000);

  it('audits a product that costs something, not the free gift listed first', async () => {
    const shop = await startFixtureStore({ freeGiftFirst: true });
    try {
      const repo = new MemoryAuditRepository(recordFor(shop, 'audit_gift'));
      const outcome = await runAudit({
        auditId: 'audit_gift',
        jobId: 'job_gift',
        env: envFor(),
        repo,
        storage: new LocalStorage(dir, 'https://assets.test'),
        dnsLookup: lookup,
      });
      expect(outcome.status).toBe('done');
      const opened = shop.requests.map((r) => r.path);
      expect(opened).toContain('/products/everyday-blue-hoodie');
      expect(opened).not.toContain('/products/evening-routine-workbook');
    } finally {
      await shop.close();
    }
  }, 180_000);

  it('reports a subscription that Add to cart starts without saying so', async () => {
    const shop = await startFixtureStore({ extraProducts: [packPickerFixtureProduct()] });
    try {
      const record = recordFor(shop, 'audit_packs');
      const repo = new MemoryAuditRepository({
        ...record,
        entryUrl: `${record.storeUrl}/products/magnesium-glycinate`,
      });
      const outcome = await runAudit({
        auditId: 'audit_packs',
        jobId: 'job_packs',
        env: envFor(),
        repo,
        storage: new LocalStorage(dir, 'https://assets.test'),
        dnsLookup: lookup,
      });
      expect(outcome.status).toBe('done');
      const finding = (id: string) => repo.persisted?.findings.find((f) => f.check.id === id);
      expect(finding('pdp.subscribe_and_save')).toMatchObject({
        status: 'fail',
        summary: 'Add to cart starts a subscription that the purchase area does not mention.',
        title: 'Subscription price and renewal are shown before Add to cart',
      });
      const guide = finding('pdp.subscribe_and_save')?.fixGuide;
      expect(guide?.what).toContain('the amount due today, the renewal charge and how often');
      expect(guide?.steps.join(' ')).not.toContain('Install a subscription app');
      expect(
        finding('pdp.subscribe_and_save')
          ?.evidence.map((e) => e.note)
          .join(' '),
      ).toContain(
        'the cart held 1 × “Magnesium Glycinate 400 mg” on the plan “Deliver every 30 days”',
      );
      // The old price is crossed out by its style only, which the capture has to record.
      expect(
        finding('pdp.price_clarity')
          ?.evidence.map((e) => e.note)
          .join(' '),
      ).toContain('Original price shown struck through: “$38.95”');
      expect(finding('pdp.sticky_atc')?.status).toBe('pass');
    } finally {
      await shop.close();
    }
  }, 180_000);

  it('does not save the result of a run another worker took over (ADR-016)', async () => {
    // Worker A runs the whole audit, but just as it starts saving, the audit is delivered again
    // and Worker B claims it (A lost its BullMQ lock while still running).
    class TakenOverAtSave extends MemoryAuditRepository {
      override async updateProgress(auditId: string, update: ProgressUpdate): Promise<void> {
        await super.updateProgress(auditId, update);
        const saving = update.steps.some((s) => s.key === 'persist' && s.status === 'running');
        if (saving && this.runs === 1) this.supersede();
      }
    }
    const repo = new TakenOverAtSave({
      ...recordFor(store, 'audit_taken_over'),
      notifyEmail: 'owner@example.org',
    });
    const outcome = await runAudit({
      auditId: 'audit_taken_over',
      jobId: 'job_1',
      env: envFor(),
      repo,
      storage: new LocalStorage(dir, 'https://assets.test'),
      dnsLookup: lookup,
      canRetry: true,
    });

    // A saved nothing, failed nothing, asked for no retry and sent no email (it returns before
    // the notification); the audit is still Worker B's to finish.
    expect(outcome).toEqual({ status: 'skipped', skipped: 'superseded' });
    expect(repo.persisted).toBeNull();
    expect(repo.failure).toBeNull();
    expect(repo.requeued).toHaveLength(0);
    expect(repo.status).toBe('crawling');
    expect(repo.runs).toBe(2);
  }, 180_000);

  it('fails cleanly with PASSWORD_PROTECTED for a password-protected store', async () => {
    const locked = await startFixtureStore({ passwordProtected: true });
    try {
      const repo = new MemoryAuditRepository(recordFor(locked, 'audit_pw'));
      const outcome = await runAudit({
        auditId: 'audit_pw',
        jobId: 'j',
        env: envFor(),
        repo,
        storage: new LocalStorage(dir, 'https://assets.test'),
        dnsLookup: lookup,
      });
      expect(outcome).toEqual({ status: 'failed', errorCode: 'PASSWORD_PROTECTED' });
      expect(repo.failure?.code).toBe('PASSWORD_PROTECTED');
      expect(repo.failure?.steps.find((s) => s.key === 'detect_platform')?.status).toBe('failed');
    } finally {
      await locked.close();
    }
  });

  it('fails cleanly with BOT_PROTECTED and ROBOTS_DISALLOWED', async () => {
    const bot = await startFixtureStore({ botProtected: true });
    try {
      const repo = new MemoryAuditRepository(recordFor(bot, 'audit_bot'));
      const outcome = await runAudit({
        auditId: 'audit_bot',
        jobId: 'j',
        env: envFor(),
        repo,
        storage: new LocalStorage(dir, 'https://assets.test'),
        dnsLookup: lookup,
      });
      expect(outcome.errorCode).toBe('BOT_PROTECTED');
    } finally {
      await bot.close();
    }
    const blocked = await startFixtureStore({ robots: 'blockAll' });
    try {
      const repo = new MemoryAuditRepository(recordFor(blocked, 'audit_robots'));
      const outcome = await runAudit({
        auditId: 'audit_robots',
        jobId: 'j',
        env: envFor(),
        repo,
        storage: new LocalStorage(dir, 'https://assets.test'),
        dnsLookup: lookup,
      });
      expect(outcome.errorCode).toBe('ROBOTS_DISALLOWED');
    } finally {
      await blocked.close();
    }
  });

  it('refuses private targets unless explicitly allowed', async () => {
    const repo = new MemoryAuditRepository(recordFor(store, 'audit_private'));
    const env = { ...envFor(), ALLOW_PRIVATE_TARGETS: false };
    const outcome = await runAudit({
      auditId: 'audit_private',
      jobId: 'j',
      env,
      repo,
      storage: new LocalStorage(dir, 'https://assets.test'),
      dnsLookup: lookup,
    });
    expect(outcome.errorCode).toBe('BLOCKED_IP');
  });

  it('skips an audit the web app already marked STALLED (worker was offline)', async () => {
    const repo = new MemoryAuditRepository({
      ...recordFor(store, 'audit_stalled'),
      status: 'failed',
      errorCode: 'STALLED',
    });
    const outcome = await runAudit({
      auditId: 'audit_stalled',
      jobId: 'j',
      env: envFor(),
      repo,
      storage: new LocalStorage(dir, 'https://assets.test'),
      dnsLookup: lookup,
    });
    expect(outcome).toEqual({ status: 'failed', errorCode: 'STALLED' });
    expect(repo.started).toBe(false);
    expect(repo.progress).toHaveLength(0);
  });
});
