import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import type { BrowserContext } from 'playwright';
import type { EvaluatedFinding } from '@storelens/checks';
import type { PrismaClient } from '@storelens/db';
import {
  CRAWL_BUDGET,
  type AuditJobData,
  type PageCapture,
  type PlatformInfo,
  type PsiBundle,
} from '@storelens/shared';
import { BrowserHttpClient } from '../browser/browser-http';
import { launchAuditBrowser, type AuditBrowser } from '../browser/manager';
import { svgLogoToPng } from '../browser/svg-logo';
import { dnsOverrideLookup, type Env } from '../env';
import { auditLogger } from '../logger';
import { RequestThrottle, SafeHttpClient } from '../net/http';
import { DnsGuard } from '../net/ssrf';
import type { Queues } from '../queues';
import { auditAssetKey, createStorage, type Storage } from '../services/storage';
import { loadRobotsPolicy } from '../services/robots';
import { fetchPsiBundle } from '../services/psi';
import { AuditError, toAuditError } from './errors';
import { PrismaAuditRepository, type AuditRecord, type AuditRepository } from './repository';
import { StepTracker } from './steps';
import { captureBrand } from './steps/brand';
import { captureAll } from './steps/capture-all';
import { detectPlatform, hasShopifyHints } from './steps/detect-platform';
import { discoverPages } from './steps/discover-pages';
import { renderEvidenceCrops } from './steps/evidence';
import { runChecks } from './steps/run-checks';
import { scoreFindings } from './steps/score';
import { validateUrl } from './steps/validate-url';
import { runLlmStage, type LlmStageResult } from '../llm/stage';
import { sendReportReadyEmail } from '../services/email';
import { auditFailureLevel, captureAuditIssue } from '../sentry';

export interface RunAuditJobInput {
  auditId: string;
  job: Job<AuditJobData>;
  prisma: PrismaClient;
  env: Env;
  queues: Queues;
}

/** Entry point used by the BullMQ worker. */
export async function runAuditJob(input: RunAuditJobInput): Promise<void> {
  const repo = new PrismaAuditRepository(input.prisma);
  await runAudit({
    auditId: input.auditId,
    jobId: input.job.id,
    env: input.env,
    repo,
    prisma: input.prisma,
    dnsLookup: dnsOverrideLookup(input.env),
  });
}

/** Time kept after the AI step for evidence crops, scoring, fix guides and saving. */
const AFTER_AI_RESERVE_MS = 45_000;

export interface RunAuditOptions {
  auditId: string;
  jobId: string | undefined;
  env: Env;
  repo: AuditRepository;
  /** Needed by the LLM stage for call logging/caching; optional in tests (mock provider). */
  prisma?: PrismaClient;
  /** Test hooks. */
  storage?: Storage;
  dnsLookup?: (hostname: string) => Promise<string[]>;
  now?: () => number;
}

export interface RunAuditOutcome {
  status: 'done' | 'failed';
  errorCode?: string;
  findings?: EvaluatedFinding[];
  overallScore?: number | null;
}

/**
 * The audit pipeline (PRD §2.3). Each step reports progress through the StepTracker; any
 * AuditError (or unexpected error, mapped to INTERNAL) marks the audit failed with a code.
 * The whole job is bounded by CRAWL_BUDGET.jobTimeoutMs (4 minutes); the AI step has its own deadline inside it.
 */
export async function runAudit(options: RunAuditOptions): Promise<RunAuditOutcome> {
  const { auditId, env, repo } = options;
  const log = auditLogger(auditId);
  const audit = await repo.load(auditId);
  if (!audit) {
    log.error('audit not found');
    return { status: 'failed', errorCode: 'INTERNAL' };
  }
  if (audit.status === 'done') {
    log.info('audit already done; skipping');
    return { status: 'done' };
  }
  // The web app gave up on this audit while it waited in the queue (worker offline) and told
  // the user to re-run it; crawling now would only spend budget on a result nobody waits for.
  if (audit.status === 'failed' && audit.errorCode === 'STALLED') {
    log.info('audit marked stalled before pickup; skipping');
    return { status: 'failed', errorCode: 'STALLED' };
  }

  // Removed from any error reported to Sentry (worker logs and reports may be public).
  const redact = [
    audit.storeUrl,
    audit.storeDomain,
    hostnameOf(audit.storeUrl),
    audit.entryUrl,
    audit.notifyEmail,
    audit.shareToken,
  ];
  let progressErrorReported = false;
  const tracker = new StepTracker(auditId, repo, (error) => {
    log.warn({ err: error }, 'progress write failed');
    if (progressErrorReported) return;
    progressErrorReported = true; // once per audit: a broken database fails every write
    captureAuditIssue(error, { auditId, stage: 'progress_write', level: 'warning', redact });
  });
  const guard = new DnsGuard({
    allowPrivate: env.ALLOW_PRIVATE_TARGETS === true,
    lookup: options.dnsLookup,
  });
  const http = new SafeHttpClient(guard, env.CRAWLER_USER_AGENT);
  const throttle = new RequestThrottle(CRAWL_BUDGET.minRequestIntervalMs);
  const storage = options.storage ?? createStorage(env);
  const botToken = `StoreLensBot/1.0 (+${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/bot)`;
  let browser: AuditBrowser | undefined;
  let probeContext: BrowserContext | undefined;
  let llmCostCents = 0;

  const jobStartedAt = Date.now();
  let jobTimer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    jobTimer = setTimeout(
      () =>
        reject(new AuditError('TIMEOUT', `Audit exceeded ${CRAWL_BUDGET.jobTimeoutMs / 1000}s`)),
      CRAWL_BUDGET.jobTimeoutMs,
    );
    jobTimer.unref();
  });
  // The race below is never reached when markStarted throws. Without this handler the timer's
  // rejection minutes later would be unhandled and crash the worker in the middle of other jobs.
  timeout.catch(() => undefined);

  try {
    await repo.markStarted(auditId, options.jobId);
    const outcome = await Promise.race([
      (async (): Promise<RunAuditOutcome> => {
        // 1. Validate URL --------------------------------------------------------------
        await tracker.start('validate_url');
        const validated = await validateUrl(audit.storeUrl, guard);
        await tracker.done('validate_url', validated.hostname);

        // 2. Detect platform -----------------------------------------------------------
        // All store-facing requests go through the browser: Shopify's edge returns 429 to
        // non-browser clients (see BrowserHttpClient). The browser is launched here so it
        // is also available for capture later.
        await tracker.start('detect_platform');
        browser = await launchAuditBrowser({
          sandbox: env.BROWSER_SANDBOX,
          guard,
          botToken,
          pinnedHosts: await guard.snapshot(),
          log,
        });
        probeContext = await browser.newContext('desktop');
        const storeHttp = new BrowserHttpClient(probeContext, log);
        await throttle.wait();
        const home = await storeHttp
          .fetch(`${validated.url}/`, { timeoutMs: 30_000 })
          .catch((error: unknown) => {
            throw new AuditError(
              'UNREACHABLE',
              error instanceof Error ? error.message : String(error),
              { cause: error },
            );
          });
        let productsJson = null;
        let cartJs = null;
        if (hasShopifyHints(home)) {
          await throttle.wait();
          productsJson = await storeHttp
            .fetch(`${validated.url}/products.json?limit=1`, { timeoutMs: 10_000 })
            .catch(() => null);
          await throttle.wait();
          cartJs = await storeHttp
            .fetch(`${validated.url}/cart.js`, { timeoutMs: 10_000 })
            .catch(() => null);
        }
        let platform: PlatformInfo = detectPlatform({ html: home, productsJson, cartJs });
        const isLimited = platform.platform !== 'shopify';
        await tracker.done(
          'detect_platform',
          platform.platform === 'shopify'
            ? `Shopify${platform.shopify?.themeName ? ` · ${platform.shopify.themeName}` : ''}`
            : `${platform.platform} (limited audit)`,
        );

        // 3. Discover pages ------------------------------------------------------------
        await tracker.start('discover_pages');
        await throttle.wait();
        const robots = await loadRobotsPolicy(validated.url, storeHttp, env.CRAWLER_USER_AGENT);
        if (robots.homepageDisallowed)
          throw new AuditError(
            'ROBOTS_DISALLOWED',
            'robots.txt disallows StoreLensBot on the homepage',
          );
        const homeFinalOrigin = new URL(home.finalUrl).origin;
        const origin = homeFinalOrigin.startsWith('http') ? homeFinalOrigin : validated.url;
        if (new URL(origin).hostname !== validated.hostname)
          await guard.resolve(new URL(origin).hostname);
        const pages = await discoverPages({
          origin,
          homepageHtml: home.body,
          platform,
          robots,
          http: storeHttp,
          throttle: () => throttle.wait(),
          entryUrl: audit.entryUrl ?? null,
        });
        await storeHttp.close();
        await probeContext.close().catch(() => undefined);
        probeContext = undefined;
        const found =
          [
            pages.landing && 'your page',
            pages.collection && 'collection',
            pages.product && 'product',
            pages.cart && 'cart',
          ]
            .filter(Boolean)
            .join(', ') || 'homepage only';
        // Tell the merchant whether the page they pasted was used (or why not).
        const entryNote = audit.entryUrl
          ? pages.notes.find((n) => /you entered/i.test(n))
          : undefined;
        await tracker.done('discover_pages', entryNote ? `${entryNote} (${found})` : found);

        // 5. Performance (starts now, awaited after capture) ---------------------------
        await tracker.start('performance');
        const psiPromise: Promise<PsiBundle | null> = env.PAGESPEED_API_KEY
          ? fetchPsiBundle(pages.home, pages.product, {
              http,
              apiKey: env.PAGESPEED_API_KEY,
              log,
            }).catch(() => null)
          : Promise.resolve(null);

        // 4. Capture -------------------------------------------------------------------
        await tracker.start('capture');
        const crawlDeadline = Date.now() + CRAWL_BUDGET.maxDurationMs;
        const captured = await captureAll({
          auditId,
          browser,
          pages,
          platform,
          robots,
          storage,
          throttle,
          storeHostname: new URL(origin).hostname,
          log,
          deadline: crawlDeadline,
          onProgress: (m) => void tracker.note('capture', m),
        });
        platform = captured.platform;
        if (captured.captures.length === 0)
          throw new AuditError('UNREACHABLE', 'No page could be captured');
        await tracker.done(
          'capture',
          `${captured.captures.length} page views${captured.skipped.length ? `, ${captured.skipped.length} skipped` : ''}`,
        );

        const psi = await psiPromise;
        if (psi) await tracker.done('performance', 'PageSpeed Insights collected');
        else
          await tracker.skip(
            'performance',
            env.PAGESPEED_API_KEY
              ? 'PageSpeed Insights unavailable'
              : 'PageSpeed Insights not configured',
          );

        // 5b. Brand for report covers: declared name + a stored copy of the logo ---------
        // Best effort and time-boxed: a store without a usable logo gets a name-only cover.
        const auditBrowser = browser;
        const brand = await Promise.race([
          captureBrand({
            auditId,
            captures: captured.captures,
            storage,
            log,
            fetchImage: async (url, maxBytes) => {
              const context = await auditBrowser.newContext('desktop');
              try {
                await throttle.wait();
                return await new BrowserHttpClient(context, log).fetchBytes(url, {
                  maxBytes,
                  timeoutMs: 15_000,
                });
              } finally {
                await context.close().catch(() => undefined);
              }
            },
            svgToPng: (svg) => svgLogoToPng(auditBrowser.browser, svg),
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 25_000).unref()),
        ]).catch(() => null);

        // 6. Deterministic checks -------------------------------------------------------
        await tracker.start('run_checks');
        const store = { url: origin, domain: validated.domain, hostname: new URL(origin).hostname };
        const checks = runChecks({ store, platform, captures: captured.captures, psi, log });
        await tracker.done('run_checks', `${checks.findings.length} checks evaluated`);

        // 7. LLM checks + 9. personalization --------------------------------------------
        await tracker.start('llm_checks');
        const llm: LlmStageResult = await runLlmStage({
          auditId,
          env,
          ctx: checks.ctx,
          deferred: checks.deferred,
          findings: checks.findings,
          captures: captured.captures,
          artifacts: captured.artifacts,
          prisma: options.prisma,
          log,
          // Leave time for evidence crops (≤25 s), scoring and saving after the AI step.
          deadline: jobStartedAt + CRAWL_BUDGET.jobTimeoutMs - AFTER_AI_RESERVE_MS,
        });
        llmCostCents = llm.costCents;
        const findings = [...checks.findings, ...llm.findings];
        await tracker.done('llm_checks', llm.summary);

        // 8. Score ----------------------------------------------------------------------
        await tracker.start('score');
        const scored = scoreFindings(findings);
        await tracker.done(
          'score',
          scored.overallScore === null ? 'no scorable checks' : `overall ${scored.overallScore}`,
        );

        // 9. Fix guides (templates already rendered; crops + personalization) -----------
        await tracker.start('fix_guides');
        const crops = await renderEvidenceCrops({
          auditId,
          findings,
          artifacts: captured.artifacts,
          storage,
          log,
          deadline: Date.now() + 25_000,
        });
        await tracker.done('fix_guides', `${crops} evidence crops`);

        // 10. Persist -------------------------------------------------------------------
        await tracker.start('persist');
        const captureKeys = await uploadCaptures(auditId, captured.captures, storage, log, redact);
        await repo.persistResults({
          audit,
          platform,
          captures: captured.captures,
          captureKeys,
          findings,
          categoryScores: scored.categoryScores,
          overallScore: scored.overallScore,
          psi,
          isLimited,
          llmCostCents,
          apiCostCents: 0,
          personalization: llm.personalization,
          brand,
        });
        await notify(audit, env, log, scored.overallScore, redact);
        await tracker.done('persist');
        log.info(
          { overallScore: scored.overallScore, findings: findings.length, llmCostCents },
          'audit complete',
        );
        return { status: 'done', findings, overallScore: scored.overallScore };
      })(),
      timeout,
    ]);
    return outcome;
  } catch (error) {
    const auditError = toAuditError(error);
    const stage = tracker.steps.find((s) => s.status === 'running')?.key ?? 'setup';
    tracker.failCurrent(auditError.merchantMessage);
    log.error({ err: error, code: auditError.code }, 'audit failed');
    const level = auditFailureLevel(auditError.code);
    if (level) captureAuditIssue(error, { auditId, stage, code: auditError.code, level, redact });
    await repo
      .markFailed({
        auditId,
        code: auditError.code,
        message: auditError.detail ?? auditError.merchantMessage,
        steps: tracker.steps,
        llmCostCents,
      })
      .catch((e: unknown) => {
        log.error({ err: e }, 'failed to record failure');
        captureAuditIssue(e, { auditId, stage: 'mark_failed', redact });
      });
    return { status: 'failed', errorCode: auditError.code };
  } finally {
    clearTimeout(jobTimer);
    await probeContext?.close().catch(() => undefined);
    await browser?.close();
    await http.close().catch(() => undefined);
  }
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Store each PageCapture as JSON so the row stays small; failures just leave captureKey null. */
async function uploadCaptures(
  auditId: string,
  captures: PageCapture[],
  storage: Storage,
  log: Logger,
  redact: ReadonlyArray<string | null | undefined>,
): Promise<Array<string | null>> {
  let reported = false;
  return Promise.all(
    captures.map(async (c) => {
      try {
        const stored = await storage.put(
          auditAssetKey(auditId, 'json', `capture-${c.pageType}-${c.device}`),
          JSON.stringify(c),
          'application/json',
        );
        return stored.key;
      } catch (error) {
        log.warn({ err: error, pageType: c.pageType, device: c.device }, 'capture upload failed');
        if (!reported) {
          reported = true; // once per audit: one storage outage fails every upload
          captureAuditIssue(error, { auditId, stage: 'capture_upload', level: 'warning', redact });
        }
        return null;
      }
    }),
  );
}

async function notify(
  audit: AuditRecord,
  env: Env,
  log: Logger,
  overallScore: number | null,
  redact: ReadonlyArray<string | null | undefined>,
): Promise<void> {
  const to = audit.notifyEmail;
  if (!to) return;
  try {
    await sendReportReadyEmail({
      env,
      to,
      auditId: audit.id,
      storeDomain: audit.storeDomain,
      shareToken: audit.shareToken,
      overallScore,
    });
  } catch (error) {
    log.warn({ err: error }, 'report-ready email failed');
    captureAuditIssue(error, { auditId: audit.id, stage: 'notify', level: 'warning', redact });
  }
}
