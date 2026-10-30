-- Phase 2 (docs/plans/phase-2.md §6.1): store metrics, insights, experiments, schedules,
-- deep-audit product rows, check uplift/owner/hours, audit kind, store vertical.

-- CreateEnum
CREATE TYPE "AuditKind" AS ENUM ('standard', 'deep');

-- CreateEnum
CREATE TYPE "OwnerType" AS ENUM ('merchant', 'developer');

-- CreateEnum
CREATE TYPE "UpliftMetric" AS ENUM ('conversion_rate', 'aov');

-- CreateEnum
CREATE TYPE "MetricsSource" AS ENUM ('manual', 'shopify');

-- CreateEnum
CREATE TYPE "InsightKind" AS ENUM ('design', 'copy', 'app_bloat', 'trust');

-- CreateEnum
CREATE TYPE "InsightSeverity" AS ENUM ('high', 'medium', 'low');

-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('idea', 'planned', 'running', 'done', 'dropped');

-- CreateEnum
CREATE TYPE "ExperimentMetric" AS ENUM ('conversion_rate', 'add_to_cart_rate', 'aov', 'revenue_per_visitor');

-- CreateEnum
CREATE TYPE "ScheduleCadence" AS ENUM ('weekly', 'monthly');

-- CreateEnum
CREATE TYPE "StoreVertical" AS ENUM ('fashion', 'beauty', 'supplements', 'electronics', 'home', 'food', 'general');

-- AlterTable
ALTER TABLE "Audit" ADD COLUMN     "kind" "AuditKind" NOT NULL DEFAULT 'standard',
ADD COLUMN     "parentAuditId" TEXT;

-- AlterTable
-- Existing rows get hours derived from their effort level (same table as
-- DEFAULT_HOURS_BY_EFFORT in @storelens/shared); the worker re-syncs exact values at boot.
ALTER TABLE "CheckDefinition" ADD COLUMN     "hoursEstimate" DOUBLE PRECISION,
ADD COLUMN     "ownerType" "OwnerType" NOT NULL DEFAULT 'merchant',
ADD COLUMN     "uplift" JSONB,
ADD COLUMN     "upliftOverride" JSONB;
UPDATE "CheckDefinition" SET "hoursEstimate" = CASE "defaultEffort"
  WHEN 1 THEN 0.5 WHEN 2 THEN 1.5 WHEN 3 THEN 4 WHEN 4 THEN 8 ELSE 16 END;
ALTER TABLE "CheckDefinition" ALTER COLUMN "hoursEstimate" SET NOT NULL;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "vertical" "StoreVertical",
ADD COLUMN     "verticalSignal" JSONB;

-- CreateTable
CREATE TABLE "StoreMetrics" (
    "storeId" TEXT NOT NULL,
    "monthlySessions" INTEGER NOT NULL,
    "conversionRate" DOUBLE PRECISION NOT NULL,
    "aov" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "source" "MetricsSource" NOT NULL DEFAULT 'manual',
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreMetrics_pkey" PRIMARY KEY ("storeId")
);

-- CreateTable
CREATE TABLE "Insight" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "pageId" TEXT,
    "kind" "InsightKind" NOT NULL,
    "severity" "InsightSeverity" NOT NULL,
    "title" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "evidence" JSONB NOT NULL,
    "checkId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Insight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Experiment" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "auditId" TEXT,
    "userId" TEXT,
    "title" TEXT NOT NULL,
    "status" "ExperimentStatus" NOT NULL DEFAULT 'idea',
    "primaryMetric" "ExperimentMetric" NOT NULL,
    "iceScore" INTEGER NOT NULL,
    "plan" JSONB NOT NULL,
    "externalTool" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Experiment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductAuditRow" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "handle" TEXT,
    "title" TEXT,
    "price" TEXT,
    "imageCount" INTEGER,
    "descriptionChars" INTEGER,
    "hasReviews" BOOLEAN,
    "hasVideo" BOOLEAN,
    "missingAltCount" INTEGER,
    "checks" JSONB NOT NULL,
    "issues" TEXT[],
    "captureKey" TEXT,
    "screenshotUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductAuditRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditSchedule" (
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cadence" "ScheduleCadence" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "alertOnRegression" BOOLEAN NOT NULL DEFAULT true,
    "digest" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastAuditId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuditSchedule_pkey" PRIMARY KEY ("storeId")
);

-- CreateIndex
CREATE INDEX "Insight_auditId_kind_idx" ON "Insight"("auditId", "kind");

-- CreateIndex
CREATE INDEX "Experiment_storeId_status_idx" ON "Experiment"("storeId", "status");

-- CreateIndex
CREATE INDEX "Experiment_auditId_idx" ON "Experiment"("auditId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAuditRow_auditId_url_key" ON "ProductAuditRow"("auditId", "url");

-- CreateIndex
CREATE INDEX "AuditSchedule_enabled_nextRunAt_idx" ON "AuditSchedule"("enabled", "nextRunAt");

-- CreateIndex
CREATE INDEX "AuditSchedule_userId_idx" ON "AuditSchedule"("userId");

-- CreateIndex
CREATE INDEX "Audit_parentAuditId_idx" ON "Audit"("parentAuditId");

-- AddForeignKey
ALTER TABLE "StoreMetrics" ADD CONSTRAINT "StoreMetrics_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_parentAuditId_fkey" FOREIGN KEY ("parentAuditId") REFERENCES "Audit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Insight" ADD CONSTRAINT "Insight_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Insight" ADD CONSTRAINT "Insight_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "AuditPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAuditRow" ADD CONSTRAINT "ProductAuditRow_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditSchedule" ADD CONSTRAINT "AuditSchedule_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditSchedule" ADD CONSTRAINT "AuditSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
