import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import type { BrowserContext } from 'playwright';
import type { EvaluatedFinding } from '@storelens/checks';
import type { PrismaClient } from '@storelens/db';
import {
  AUDIT_ERROR_MESSAGES,
  AUDIT_QUEUE,
  CRAWL_BUDGET,
  type AuditErrorCode,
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
import { AuditError, AuditRetryError, RETRYABLE_AUDIT_ERRORS, toAuditError } from './errors';
import {
  PrismaAuditRepository,
  type AuditRecord,
  type AuditRepository,
  type ClaimResult,
} from './repository';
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
    canRetry: jobCanRetry(input.job),
  });
}

/** Whether BullMQ runs the job again if this attempt throws (it has attempts left). */
export function jobCanRetry(job: Pick<Job, 'attemptsMade' | 'opts'>): boolean {
  return job.attemptsMade + 1 < (job.opts.attempts ?? 1);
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
  /**
   * BullMQ runs the job again if this attempt throws. A transient failure (TIMEOUT,
   * BROWSER_CRASH, INTERNAL) then puts the audit back in line and throws AuditRetryError
   * instead of failing the audit (ADR-016). Default false: fail at once.
   */
  canRetry?: boolean;
}

export interface RunAuditOutcome {
  status: 'done' | 'failed' | 'skipped';
  errorCode?: string;
  /**
   * Why nothing ran or nothing was saved: the audit was deleted, is finished, another live run
   * holds it, or this run lost it (another run claimed it, or the reconciler put it back in line
   * or failed it) before it could record its outcome.
   */
  skipped?: 'not_found' | 'finished' | 'running' | 'superseded';
  findings?: EvaluatedFinding[];
  overallScore?: number | null;
}

/**
 * The audit pipeline (PRD §2.3). Each step reports progress through the StepTracker; any
 * AuditError (or unexpected error, mapped to INTERNAL) marks the audit failed with a code — or,
 * for a transient error while BullMQ has an attempt left, puts it back in line (ADR-016).
 * The whole job is bounded by CRAWL_BUDGET.jobTimeoutMs (4 minutes); the AI step has its own deadline inside it.
 */
export async function runAudit(options: RunAuditOptions): Promise<RunAuditOutcome> {
  const { auditId, env, repo } = options;
  const now = options.now ?? Date.now;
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
  // A failed audit is final: the web app expired it while it waited (STALLED, the user was told
  // to re-run it) or a run failed it. Crawling now would only spend budget on a stale request.
  if (audit.status === 'failed') {
    log.info({ code: audit.errorCode }, 'audit already failed; skipping');
    return { status: 'failed', ...(audit.errorCode ? { errorCode: audit.errorCode } : {}) };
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
  // Before the claim: a configuration error must leave the audit queued (it runs once fixed)
  // rather than use up its runs.
  const storage = options.storage ?? createStorage(env);
  let claim: ClaimResult;
  try {
    claim = await repo.claim(auditId, options.jobId, now());
  } catch (error) {
    // Not started, so the audit is still in line: BullMQ retries the job, and the reconciler
    // re-creates it if those attempts run out too.
    log.error({ err: error }, 'could not claim the audit');
    captureAuditIssue(error, { auditId, stage: 'claim', code: 'INTERNAL', redact });
    throw new AuditRetryError('INTERNAL');
  }
  if (!claim.ok) {
    if (claim.reason === 'missing') return { status: 'skipped', skipped: 'not_found' };
    if (claim.reason === 'finished') return { status: 'skipped', skipped: 'finished' };
    // Expired in line, or every allowed run was used up by workers that died mid-audit.
    const code: AuditErrorCode = claim.reason === 'expired' ? 'STALLED' : 'INTERNAL';
    const failed = await repo.abandon({
      auditId,
      code,
      message:
        claim.reason === 'expired'
          ? AUDIT_ERROR_MESSAGES.STALLED
          : `Stopped after ${AUDIT_QUEUE.maxRuns} runs: the worker kept stopping mid-audit.`,
      now: now(),
    });
    if (!failed) {
      log.info({ reason: claim.reason }, 'audit held by a live run; skipping');
      return { status: 'skipped', skipped: 'running' };
    }
    log.warn({ reason: claim.reason, code }, 'audit not started');
    if (claim.reason === 'max_runs') {
      captureAuditIssue(new Error(`Audit stopped after ${AUDIT_QUEUE.maxRuns} runs`), {
        auditId,
        stage: 'claim',
        code,
      });
    }
    return { status: 'failed', errorCode: code };
  }
  const run = claim.run;

  let progressErrorReported = false;
  const tracker = new StepTracker(auditId, repo, run, (error) => {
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
  // The timer's rejection must never go unhandled: it would crash the worker in the middle of
  // other jobs.
  timeout.catch(() => undefined);
  // Proof of life between progress writes (a capture or AI step can take minutes): without it
  // the web app and the reconciler would take a slow step for a dead worker. A heartbeat that no
  // longer applies means this run lost the audit (ADR-016): another run claimed it, or the
  // reconciler put it back in line or failed it. Nothing this run writes would count, so it
  // stops at its next step instead of crawling on.
  let heartbeatErrorLogged = false;
  let takenOver = false;
  const heartbeat = setInterval(() => {
    repo
      .heartbeat(auditId, run)
      .then((held) => {
        if (held) return;
        takenOver = true;
        tracker.stop();
      })
      .catch((error: unknown) => {
        if (heartbeatErrorLogged) return;
        heartbeatErrorLogged = true;
        log.warn({ err: error }, 'heartbeat write failed');
      });
  }, AUDIT_QUEUE.heartbeatIntervalMs);
  heartbeat.unref();

  try {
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
        // The job timer may have fired during the uploads: a stopped run never saves.
        tracker.assertRunning();
        const saved = await repo.persistResults({
          audit,
          run,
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
          steps: tracker.completedSteps('persist'),
          brand,
        });
        if (!saved) {
          // This run no longer holds the audit: delivered twice (a worker lost its lock while
          // still running) and another run claimed it, or the reconciler put it back in line or
          // failed it. That run's outcome stands, and only it emails the merchant.
          log.warn('audit no longer held by this run; this result was not saved');
          return { status: 'skipped', skipped: 'superseded' };
        }
        await notify(audit, env, log, scored.overallScore, redact);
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
    // On TIMEOUT the pipeline above is still running: end it before the audit is failed or put
    // back in line, so it cannot write progress, start another step or save a result.
    tracker.stop();
    if (takenOver) {
      // Stopped because another run holds the audit: its outcome stands, nothing to report.
      log.warn({ run }, 'audit taken over by another run; this run stopped');
      return { status: 'skipped', skipped: 'superseded' };
    }
    const auditError = toAuditError(error);
    const stage = tracker.steps.find((s) => s.status === 'running')?.key ?? 'setup';
    tracker.failCurrent(auditError.merchantMessage);
    // One more run for a transient error, if BullMQ will make it and runs are left.
    const retry =
      options.canRetry === true &&
      RETRYABLE_AUDIT_ERRORS.has(auditError.code) &&
      run < AUDIT_QUEUE.maxRuns;
    log.error({ err: error, code: auditError.code, run, retry }, 'audit failed');
    const level = auditFailureLevel(auditError.code);
    if (level) {
      captureAuditIssue(error, {
        auditId,
        stage,
        code: auditError.code,
        // A failure that is retried is not the end of the audit: report it as a warning.
        level: retry ? 'warning' : level,
        redact,
      });
    }
    if (retry) {
      const requeued = await repo
        .requeue({ auditId, run, llmCostCents })
        .catch((e: unknown): boolean => {
          // BullMQ still retries: the next run can claim the audit in any active status.
          log.error({ err: e }, 'failed to put the audit back in line');
          return true;
        });
      // Lost the audit meanwhile: whoever holds it now decides; a retry would only take it over.
      if (!requeued) return superseded(log, run);
      throw new AuditRetryError(auditError.code);
    }
    const failed = await repo
      .markFailed({
        auditId,
        run,
        code: auditError.code,
        message: auditError.detail ?? auditError.merchantMessage,
        steps: tracker.steps,
        llmCostCents,
      })
      .catch((e: unknown): boolean => {
        log.error({ err: e }, 'failed to record failure');
        captureAuditIssue(e, { auditId, stage: 'mark_failed', redact });
        return true;
      });
    if (!failed) return superseded(log, run);
    return { status: 'failed', errorCode: auditError.code };
  } finally {
    clearInterval(heartbeat);
    clearTimeout(jobTimer);
    await probeContext?.close().catch(() => undefined);
    await browser?.close();
    await http.close().catch(() => undefined);
  }
}

/** The outcome of a run that lost its audit to another run before it could record its own. */
function superseded(log: Logger, run: number): RunAuditOutcome {
  log.warn({ run }, 'audit no longer held by this run; its outcome was not recorded');
  return { status: 'skipped', skipped: 'superseded' };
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
