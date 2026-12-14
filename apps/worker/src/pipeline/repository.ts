import type { EvaluatedFinding } from '@storelens/checks';
import { Prisma, toJsonValue, type PrismaClient } from '@storelens/db';
import {
  ACTIVE_AUDIT_STATUSES,
  AUDIT_QUEUE,
  RUNNING_AUDIT_STATUSES,
  isActiveAuditStatus,
  type AuditErrorCode,
  type AuditStatus,
  type AuditStep,
  type CategoryScores,
  type PageCapture,
  type PlatformInfo,
  type PsiBundle,
  type StoreBrand,
} from '@storelens/shared';

/** What the pipeline needs to know about the audit before it starts. */
export interface AuditRecord {
  id: string;
  storeId: string;
  storeUrl: string;
  storeDomain: string;
  /** The page the merchant pasted (null = homepage). */
  entryUrl?: string | null;
  status: AuditStatus;
  /** Set when the audit already failed (e.g. STALLED, marked by the web app). */
  errorCode?: string | null;
  userId: string | null;
  notifyEmail: string | null;
  shareToken: string;
}

export interface ProgressUpdate {
  status?: AuditStatus;
  progress: number;
  steps: AuditStep[];
  /** The run writing (from `claim`). A superseded run's writes are ignored. */
  run: number;
}

export interface PersistInput {
  audit: AuditRecord;
  /** The run saving (from `claim`). Only the run that currently holds the audit can save. */
  run: number;
  platform: PlatformInfo;
  captures: PageCapture[];
  /** Storage keys of the uploaded PageCapture JSON per capture, in the same order. */
  captureKeys: Array<string | null>;
  findings: EvaluatedFinding[];
  categoryScores: CategoryScores;
  overallScore: number | null;
  psi: PsiBundle | null;
  isLimited: boolean;
  llmCostCents: number;
  apiCostCents: number;
  personalization: Map<string, { title: string; why: string }>;
  /** Final step list (all finished), saved together with the result. */
  steps: AuditStep[];
  /** The store's declared name and stored logo copy (report covers); null when none was read. */
  brand?: StoreBrand | null;
}

export interface FailureInput {
  auditId: string;
  /** The run recording the failure (from `claim`). */
  run: number;
  code: AuditErrorCode;
  message: string;
  steps: AuditStep[];
  llmCostCents: number;
}

/** A run that hit a transient error puts the audit back in line for BullMQ's retry. */
export interface RequeueInput {
  auditId: string;
  run: number;
  llmCostCents: number;
}

/** Fail an audit no live worker is running (expired, or out of runs). */
export interface AbandonInput {
  auditId: string;
  code: AuditErrorCode;
  message: string;
  now: number;
}

/**
 * - ok: this run owns the audit; `run` numbers its writes;
 * - missing: the audit was deleted;
 * - finished: done or failed already;
 * - expired: requested longer than AUDIT_QUEUE.expireAfterMs ago;
 * - max_runs: AUDIT_QUEUE.maxRuns runs already started.
 */
export type ClaimResult =
  | { ok: true; run: number }
  | { ok: false; reason: 'missing' | 'finished' | 'expired' | 'max_runs' };

/**
 * Persistence boundary so the pipeline can be integration-tested without a database.
 *
 * Every write of a run is fenced (ADR-016): it applies only while that run holds the audit — the
 * audit is running (crawling, analyzing or scoring, not back in line or finished) and `attempts`
 * still equals the run number `claim` returned. An audit delivered twice — a worker that lost its
 * lock while still running, or a job re-created by the reconciler — therefore never ends with two
 * result sets, a result from a superseded run, or a finished audit flipped back to running: once
 * another run claims the audit, the old run's progress, heartbeats, failure, requeue and result
 * are all ignored. The save is one conditional UPDATE, so of two saves that race only the first
 * to commit can match. Only `claim` and `abandon` (no run yet) are not fenced by run.
 */
export interface AuditRepository {
  load(auditId: string): Promise<AuditRecord | null>;
  /** Start a new run: only while the audit is active, not expired and has runs left. */
  claim(auditId: string, jobId: string | undefined, now: number): Promise<ClaimResult>;
  /**
   * Tell the web app and the reconciler that this run is alive. False once the run no longer
   * holds the audit (another run claimed it, or it was put back in line or finished): the run
   * should stop.
   */
  heartbeat(auditId: string, run: number): Promise<boolean>;
  updateProgress(auditId: string, update: ProgressUpdate): Promise<void>;
  /** Save the result. False when this run no longer holds the audit (nothing was written). */
  persistResults(input: PersistInput): Promise<boolean>;
  /** Fail the audit. False when this run no longer holds it (nothing was written). */
  markFailed(input: FailureInput): Promise<boolean>;
  /** Put the audit back in line. False when this run no longer holds it (nothing was written). */
  requeue(input: RequeueInput): Promise<boolean>;
  /** True when the audit was failed (false: finished already, or a live worker holds it). */
  abandon(input: AbandonInput): Promise<boolean>;
}

const ACTIVE = [...ACTIVE_AUDIT_STATUSES];
const RUNNING = [...RUNNING_AUDIT_STATUSES];

/**
 * The fence of every write a run makes (ADR-016): the audit is running and `run` is still its
 * latest claim. Exported for the tests.
 */
export function heldBy(auditId: string, run: number): Prisma.AuditWhereInput {
  return { id: auditId, attempts: run, status: { in: RUNNING } };
}

/** No live heartbeat: never claimed, or the worker that claimed it is gone. */
export function abandonedSince(now: number): Prisma.AuditWhereInput {
  return {
    OR: [
      { lastHeartbeatAt: null },
      { lastHeartbeatAt: { lt: new Date(now - AUDIT_QUEUE.heartbeatStaleMs) } },
    ],
  };
}

export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async load(auditId: string): Promise<AuditRecord | null> {
    const audit = await this.prisma.audit.findUnique({
      where: { id: auditId },
      include: { store: true },
    });
    if (!audit) return null;
    return {
      id: audit.id,
      storeId: audit.storeId,
      storeUrl: audit.store.url,
      storeDomain: audit.store.domain,
      entryUrl: audit.entryUrl,
      status: audit.status,
      errorCode: audit.errorCode,
      userId: audit.userId,
      notifyEmail: audit.notifyEmail,
      shareToken: audit.shareToken,
    };
  }

  async claim(auditId: string, jobId: string | undefined, now: number): Promise<ClaimResult> {
    const expiredBefore = new Date(now - AUDIT_QUEUE.expireAfterMs);
    // One statement (UPDATE … RETURNING): two workers claiming at once get different run numbers.
    const [claimed] = await this.prisma.audit.updateManyAndReturn({
      where: {
        id: auditId,
        status: { in: ACTIVE },
        createdAt: { gte: expiredBefore },
        attempts: { lt: AUDIT_QUEUE.maxRuns },
      },
      data: {
        status: 'crawling',
        attempts: { increment: 1 },
        startedAt: new Date(now),
        lastHeartbeatAt: new Date(now),
        jobId: jobId ?? null,
        progress: 0,
        steps: toJsonValue([]),
        errorCode: null,
        errorMessage: null,
      },
      select: { attempts: true },
    });
    if (claimed) return { ok: true, run: claimed.attempts };
    const audit = await this.prisma.audit.findUnique({
      where: { id: auditId },
      select: { status: true, createdAt: true },
    });
    if (!audit) return { ok: false, reason: 'missing' };
    if (!isActiveAuditStatus(audit.status)) return { ok: false, reason: 'finished' };
    if (audit.createdAt < expiredBefore) return { ok: false, reason: 'expired' };
    return { ok: false, reason: 'max_runs' };
  }

  async heartbeat(auditId: string, run: number): Promise<boolean> {
    const result = await this.prisma.audit.updateMany({
      where: heldBy(auditId, run),
      data: { lastHeartbeatAt: new Date() },
    });
    return result.count === 1;
  }

  async updateProgress(auditId: string, update: ProgressUpdate): Promise<void> {
    await this.prisma.audit.updateMany({
      // A write that lands after the run put the audit back in line must not make it look
      // started again.
      where: heldBy(auditId, update.run),
      data: {
        progress: update.progress,
        steps: toJsonValue(update.steps),
        lastHeartbeatAt: new Date(),
        ...(update.status ? { status: update.status } : {}),
      },
    });
  }

  async persistResults(input: PersistInput): Promise<boolean> {
    const { audit, platform } = input;
    const currency =
      platform.shopify?.currency ?? input.captures.find((c) => c.cart)?.cart?.currency ?? null;

    return this.prisma.$transaction(async (tx) => {
      // Finish the audit first, and only if this run still holds it. A run that was superseded
      // (another run claimed the audit), put back in line or finished elsewhere matches no row.
      // A concurrent UPDATE of the row (another save, a claim) makes this one wait for the row
      // lock and re-check the condition after that commit (READ COMMITTED), so of two racing
      // writes only the first to commit applies, and pages and findings are never replaced or
      // doubled by a second run. Everything below runs only after this guard matched.
      const finished = await tx.audit.updateMany({
        where: heldBy(audit.id, input.run),
        data: {
          status: 'done',
          progress: 100,
          steps: toJsonValue(input.steps),
          overallScore: input.overallScore,
          categoryScores: toJsonValue(input.categoryScores),
          platformInfo: toJsonValue(platform),
          psi: input.psi ? toJsonValue(input.psi) : Prisma.DbNull,
          brand: input.brand ? toJsonValue(input.brand) : Prisma.DbNull,
          isLimited: input.isLimited,
          llmCostCents: { increment: input.llmCostCents },
          apiCostCents: input.apiCostCents,
          finishedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        },
      });
      if (finished.count === 0) return false;

      await tx.store.update({
        where: { id: audit.storeId },
        data: {
          platform: platform.platform,
          shopifyShopDomain: platform.shopify?.shopDomain ?? null,
          // The real theme (schema name + version, e.g. "Dawn 15.0.0"), not the merchant's
          // label ("Copy of Dawn – live"); fall back to the label for pre-2.0 themes.
          themeName: platform.shopify?.themeSchemaName
            ? [platform.shopify.themeSchemaName, platform.shopify.themeSchemaVersion]
                .filter(Boolean)
                .join(' ')
            : (platform.shopify?.themeName ?? null),
          detectedApps: toJsonValue(platform.detectedApps),
          currency,
        },
      });

      await tx.auditPage.deleteMany({ where: { auditId: audit.id } });
      await tx.auditPage.createMany({
        data: input.captures.map((c, i) => ({
          auditId: audit.id,
          pageType: c.pageType,
          device: c.device,
          url: c.url,
          finalUrl: c.finalUrl,
          title: c.dom.title || null,
          httpStatus: c.httpStatus,
          screenshotUrls: toJsonValue(c.screenshots),
          captureKey: input.captureKeys[i] ?? null,
          metrics: toJsonValue({
            loadTimeMs: c.loadTimeMs,
            requestCount: c.resources.requestCount,
            transferBytes: c.resources.transferBytes,
            thirdPartyHosts: c.resources.thirdPartyHosts.length,
            thirdPartyScriptCount: c.resources.thirdPartyScriptCount,
            consoleErrorCount: c.consoleErrors.length,
            documentHeight: c.dom.documentHeight,
            drawerOpened: c.drawerOpened ?? null,
            cartItemCount: c.cart?.itemCount ?? null,
            productTitle: c.product?.title ?? null,
            // Popups / overlays seen as a first-time shopper (report: shopper journey).
            overlays: c.overlays ?? null,
          }),
        })),
        skipDuplicates: true,
      });

      await tx.finding.deleteMany({ where: { auditId: audit.id } });
      await tx.finding.createMany({
        data: input.findings.map((f) => {
          const personalized = input.personalization.get(f.check.id);
          return {
            auditId: audit.id,
            checkId: f.check.id,
            checkVersion: f.check.version,
            category: f.check.category,
            pageType: f.check.pageType,
            device: f.evidence.find((e) => e.device)?.device ?? f.check.devices[0] ?? null,
            status: f.status,
            impact: f.impact,
            effort: f.effort,
            confidence: f.confidence,
            priorityScore: f.priorityScore,
            title: f.check.title,
            summary: f.summary,
            whyItMatters: f.check.whyItMatters,
            evidence: toJsonValue(f.evidence),
            fixGuide: toJsonValue(f.fixGuide),
            personalizedTitle: personalized?.title ?? null,
            personalizedWhy: personalized?.why ?? null,
            isAov: f.isAov,
          };
        }),
      });
      return true;
    });
  }

  async markFailed(input: FailureInput): Promise<boolean> {
    const result = await this.prisma.audit.updateMany({
      // Not once the reconciler put the audit back in line: its next run decides the outcome.
      where: heldBy(input.auditId, input.run),
      data: {
        status: 'failed',
        errorCode: input.code,
        errorMessage: input.message.slice(0, 1000),
        steps: toJsonValue(input.steps),
        llmCostCents: { increment: input.llmCostCents },
        finishedAt: new Date(),
      },
    });
    return result.count === 1;
  }

  async requeue(input: RequeueInput): Promise<boolean> {
    const result = await this.prisma.audit.updateMany({
      where: heldBy(input.auditId, input.run),
      data: {
        status: 'queued',
        progress: 0,
        steps: toJsonValue([]),
        lastHeartbeatAt: null,
        llmCostCents: { increment: input.llmCostCents },
      },
    });
    return result.count === 1;
  }

  async abandon(input: AbandonInput): Promise<boolean> {
    const result = await this.prisma.audit.updateMany({
      where: { id: input.auditId, status: { in: ACTIVE }, ...abandonedSince(input.now) },
      data: {
        status: 'failed',
        errorCode: input.code,
        errorMessage: input.message.slice(0, 1000),
        finishedAt: new Date(input.now),
      },
    });
    return result.count === 1;
  }
}

/**
 * In-memory repository for pipeline integration tests (no database). Mirrors the guards of the
 * Prisma repository that the pipeline relies on: claims need an active audit and runs left, and
 * every write of a run applies only while that run holds the running audit (`heldBy`).
 */
export class MemoryAuditRepository implements AuditRepository {
  readonly progress: ProgressUpdate[] = [];
  persisted: PersistInput | null = null;
  failure: FailureInput | null = null;
  readonly requeued: RequeueInput[] = [];
  abandoned: AbandonInput | null = null;
  started = false;
  /** Runs started (the `attempts` column). */
  runs = 0;
  heartbeats = 0;
  status: AuditStatus;

  constructor(private readonly record: AuditRecord) {
    this.status = record.status;
  }

  /** Same fence as `heldBy`: the audit is running and `run` is its latest claim. */
  private holds(run: number): boolean {
    return (RUNNING_AUDIT_STATUSES as readonly string[]).includes(this.status) && run === this.runs;
  }

  /**
   * Tests only: another worker claims the audit (a duplicate delivery), so the run in progress
   * is superseded, as `claim` would do it in Postgres.
   */
  supersede(): number {
    this.runs += 1;
    this.status = 'crawling';
    return this.runs;
  }

  async load(auditId: string): Promise<AuditRecord | null> {
    return auditId === this.record.id ? { ...this.record, status: this.status } : null;
  }
  async claim(auditId: string): Promise<ClaimResult> {
    if (auditId !== this.record.id) return { ok: false, reason: 'missing' };
    if (!isActiveAuditStatus(this.status)) return { ok: false, reason: 'finished' };
    if (this.runs >= AUDIT_QUEUE.maxRuns) return { ok: false, reason: 'max_runs' };
    this.runs += 1;
    this.started = true;
    this.status = 'crawling';
    return { ok: true, run: this.runs };
  }
  async heartbeat(_auditId: string, run: number): Promise<boolean> {
    if (!this.holds(run)) return false;
    this.heartbeats += 1;
    return true;
  }
  async updateProgress(_auditId: string, update: ProgressUpdate): Promise<void> {
    if (!this.holds(update.run)) return;
    if (update.status) this.status = update.status;
    this.progress.push(structuredClone(update));
  }
  async persistResults(input: PersistInput): Promise<boolean> {
    if (!this.holds(input.run)) return false;
    this.status = 'done';
    this.persisted = input;
    // Saved together with the result, like the Prisma repository's single transaction.
    this.progress.push({ progress: 100, steps: structuredClone(input.steps), run: input.run });
    return true;
  }
  async markFailed(input: FailureInput): Promise<boolean> {
    if (!this.holds(input.run)) return false;
    this.status = 'failed';
    this.failure = input;
    return true;
  }
  async requeue(input: RequeueInput): Promise<boolean> {
    if (!this.holds(input.run)) return false;
    this.status = 'queued';
    this.requeued.push(input);
    return true;
  }
  async abandon(input: AbandonInput): Promise<boolean> {
    if (!isActiveAuditStatus(this.status)) return false;
    this.status = 'failed';
    this.abandoned = input;
    return true;
  }
}
