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
  run?: number;
}

export interface PersistInput {
  audit: AuditRecord;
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
 * Writes are guarded (ADR-016) so an audit delivered twice — a worker that lost its lock while
 * still running, or a job re-created by the reconciler — never ends with two result sets or a
 * finished audit flipped back to running: failure and requeue writes only apply to the latest run
 * while the audit is active, its progress and heartbeats only while it is running (not once it
 * is back in line); the first run to save a result wins.
 */
export interface AuditRepository {
  load(auditId: string): Promise<AuditRecord | null>;
  /** Start a new run: only while the audit is active, not expired and has runs left. */
  claim(auditId: string, jobId: string | undefined, now: number): Promise<ClaimResult>;
  /** Tell the web app and the reconciler that this run is alive. */
  heartbeat(auditId: string, run: number): Promise<void>;
  updateProgress(auditId: string, update: ProgressUpdate): Promise<void>;
  /** Save the result. False when the audit already finished elsewhere (that outcome stays). */
  persistResults(input: PersistInput): Promise<boolean>;
  markFailed(input: FailureInput): Promise<void>;
  requeue(input: RequeueInput): Promise<void>;
  /** True when the audit was failed (false: finished already, or a live worker holds it). */
  abandon(input: AbandonInput): Promise<boolean>;
}

const ACTIVE = [...ACTIVE_AUDIT_STATUSES];
const RUNNING = [...RUNNING_AUDIT_STATUSES];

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

  async heartbeat(auditId: string, run: number): Promise<void> {
    await this.prisma.audit.updateMany({
      where: { id: auditId, attempts: run, status: { in: RUNNING } },
      data: { lastHeartbeatAt: new Date() },
    });
  }

  async updateProgress(auditId: string, update: ProgressUpdate): Promise<void> {
    await this.prisma.audit.updateMany({
      where: {
        id: auditId,
        // A run writes only while it runs: a write that lands after the run put the audit back
        // in line must not make it look started again.
        ...(update.run === undefined
          ? { status: { in: ACTIVE } }
          : { status: { in: RUNNING }, attempts: update.run }),
      },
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
      // Finish the audit first, and only if it is still active: the first run to get here wins.
      // A concurrent run's transaction waits on this row lock, re-checks the status after commit
      // and backs off, so its pages and findings never replace (or double) these.
      const finished = await tx.audit.updateMany({
        where: { id: audit.id, status: { in: ACTIVE } },
        data: {
          status: 'done',
          progress: 100,
          steps: toJsonValue(input.steps),
          overallScore: input.overallScore,
          categoryScores: toJsonValue(input.categoryScores),
          platformInfo: toJsonValue(platform),
          psi: input.psi ? toJsonValue(input.psi) : Prisma.DbNull,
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

  async markFailed(input: FailureInput): Promise<void> {
    await this.prisma.audit.updateMany({
      where: { id: input.auditId, attempts: input.run, status: { in: ACTIVE } },
      data: {
        status: 'failed',
        errorCode: input.code,
        errorMessage: input.message.slice(0, 1000),
        steps: toJsonValue(input.steps),
        llmCostCents: { increment: input.llmCostCents },
        finishedAt: new Date(),
      },
    });
  }

  async requeue(input: RequeueInput): Promise<void> {
    await this.prisma.audit.updateMany({
      where: { id: input.auditId, attempts: input.run, status: { in: ACTIVE } },
      data: {
        status: 'queued',
        progress: 0,
        steps: toJsonValue([]),
        lastHeartbeatAt: null,
        llmCostCents: { increment: input.llmCostCents },
      },
    });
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
 * Prisma repository that the pipeline relies on: claims need an active audit and runs left, a
 * superseded run's writes are ignored, and only the first result is kept.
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

  private isCurrent(run: number | undefined): boolean {
    return isActiveAuditStatus(this.status) && (run === undefined || run === this.runs);
  }

  /** Progress and heartbeats of a run count only while it runs (not once back in line). */
  private isRunning(run: number | undefined): boolean {
    if (run === undefined) return isActiveAuditStatus(this.status);
    return (RUNNING_AUDIT_STATUSES as readonly string[]).includes(this.status) && run === this.runs;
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
  async heartbeat(_auditId: string, run: number): Promise<void> {
    if (this.isRunning(run)) this.heartbeats += 1;
  }
  async updateProgress(_auditId: string, update: ProgressUpdate): Promise<void> {
    if (!this.isRunning(update.run)) return;
    if (update.status) this.status = update.status;
    this.progress.push(structuredClone(update));
  }
  async persistResults(input: PersistInput): Promise<boolean> {
    if (!isActiveAuditStatus(this.status)) return false;
    this.status = 'done';
    this.persisted = input;
    // Saved together with the result, like the Prisma repository's single transaction.
    this.progress.push({ progress: 100, steps: structuredClone(input.steps) });
    return true;
  }
  async markFailed(input: FailureInput): Promise<void> {
    if (!this.isCurrent(input.run)) return;
    this.status = 'failed';
    this.failure = input;
  }
  async requeue(input: RequeueInput): Promise<void> {
    if (!this.isCurrent(input.run)) return;
    this.status = 'queued';
    this.requeued.push(input);
  }
  async abandon(input: AbandonInput): Promise<boolean> {
    if (!isActiveAuditStatus(this.status)) return false;
    this.status = 'failed';
    this.abandoned = input;
    return true;
  }
}
