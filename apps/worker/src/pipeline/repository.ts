import type { EvaluatedFinding } from '@storelens/checks';
import { Prisma, toJsonValue, type PrismaClient } from '@storelens/db';
import type {
  AuditErrorCode,
  AuditStatus,
  AuditStep,
  CategoryScores,
  PageCapture,
  PlatformInfo,
  PsiBundle,
  StoreBrand,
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
  /** The store's declared name and stored logo copy (report covers); null when none was read. */
  brand?: StoreBrand | null;
}

export interface FailureInput {
  auditId: string;
  code: AuditErrorCode;
  message: string;
  steps: AuditStep[];
  llmCostCents: number;
}

/** Persistence boundary so the pipeline can be integration-tested without a database. */
export interface AuditRepository {
  load(auditId: string): Promise<AuditRecord | null>;
  markStarted(auditId: string, jobId: string | undefined): Promise<void>;
  updateProgress(auditId: string, update: ProgressUpdate): Promise<void>;
  persistResults(input: PersistInput): Promise<void>;
  markFailed(input: FailureInput): Promise<void>;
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

  async markStarted(auditId: string, jobId: string | undefined): Promise<void> {
    await this.prisma.audit.update({
      where: { id: auditId },
      data: {
        status: 'crawling',
        startedAt: new Date(),
        jobId: jobId ?? null,
        errorCode: null,
        errorMessage: null,
      },
    });
  }

  async updateProgress(auditId: string, update: ProgressUpdate): Promise<void> {
    await this.prisma.audit.update({
      where: { id: auditId },
      data: {
        progress: update.progress,
        steps: toJsonValue(update.steps),
        ...(update.status ? { status: update.status } : {}),
      },
    });
  }

  async persistResults(input: PersistInput): Promise<void> {
    const { audit, platform } = input;
    const productCapture = input.captures.find((c) => c.product);
    const currency =
      platform.shopify?.currency ?? input.captures.find((c) => c.cart)?.cart?.currency ?? null;

    await this.prisma.$transaction(async (tx) => {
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

      await tx.audit.update({
        where: { id: audit.id },
        data: {
          status: 'done',
          progress: 100,
          overallScore: input.overallScore,
          categoryScores: toJsonValue(input.categoryScores),
          platformInfo: toJsonValue(platform),
          psi: input.psi ? toJsonValue(input.psi) : Prisma.DbNull,
          brand: input.brand ? toJsonValue(input.brand) : Prisma.DbNull,
          isLimited: input.isLimited,
          llmCostCents: input.llmCostCents,
          apiCostCents: input.apiCostCents,
          finishedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        },
      });
    });
    void productCapture;
  }

  async markFailed(input: FailureInput): Promise<void> {
    await this.prisma.audit.update({
      where: { id: input.auditId },
      data: {
        status: 'failed',
        errorCode: input.code,
        errorMessage: input.message.slice(0, 1000),
        steps: toJsonValue(input.steps),
        llmCostCents: input.llmCostCents,
        finishedAt: new Date(),
      },
    });
  }
}

/** In-memory repository for pipeline integration tests (no database). */
export class MemoryAuditRepository implements AuditRepository {
  readonly progress: ProgressUpdate[] = [];
  persisted: PersistInput | null = null;
  failure: FailureInput | null = null;
  started = false;

  constructor(private readonly record: AuditRecord) {}

  async load(auditId: string): Promise<AuditRecord | null> {
    return auditId === this.record.id ? this.record : null;
  }
  async markStarted(): Promise<void> {
    this.started = true;
  }
  async updateProgress(_auditId: string, update: ProgressUpdate): Promise<void> {
    this.progress.push(structuredClone(update));
  }
  async persistResults(input: PersistInput): Promise<void> {
    this.persisted = input;
  }
  async markFailed(input: FailureInput): Promise<void> {
    this.failure = input;
  }
}
