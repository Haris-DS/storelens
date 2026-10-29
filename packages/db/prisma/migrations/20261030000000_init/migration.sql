-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('user', 'admin');

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('shopify', 'woocommerce', 'bigcommerce', 'squarespace', 'wix', 'magento', 'salla', 'other', 'unknown');

-- CreateEnum
CREATE TYPE "AuditStatus" AS ENUM ('queued', 'crawling', 'analyzing', 'scoring', 'done', 'failed');

-- CreateEnum
CREATE TYPE "PageType" AS ENUM ('home', 'collection', 'product', 'cart', 'cart_drawer');

-- CreateEnum
CREATE TYPE "Device" AS ENUM ('mobile', 'desktop');

-- CreateEnum
CREATE TYPE "CheckMethod" AS ENUM ('rule', 'llm', 'hybrid');

-- CreateEnum
CREATE TYPE "CheckCategory" AS ENUM ('speed', 'trust', 'product_page', 'navigation_discovery', 'cart_checkout', 'aov_levers', 'mobile_ux');

-- CreateEnum
CREATE TYPE "FindingStatus" AS ENUM ('pass', 'fail', 'warning', 'not_detectable');

-- CreateEnum
CREATE TYPE "ProgressState" AS ENUM ('todo', 'in_progress', 'done', 'ignored');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('new', 'contacted', 'qualified', 'won', 'lost');

-- CreateEnum
CREATE TYPE "PdfStatus" AS ENUM ('queued', 'rendering', 'ready', 'failed');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'user',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "whiteLabel" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Store" (
    "id" TEXT NOT NULL,
    "orgId" TEXT,
    "url" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "platform" "Platform" NOT NULL DEFAULT 'unknown',
    "shopifyShopDomain" TEXT,
    "themeName" TEXT,
    "detectedApps" JSONB NOT NULL DEFAULT '[]',
    "currency" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Audit" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT,
    "status" "AuditStatus" NOT NULL DEFAULT 'queued',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "overallScore" INTEGER,
    "categoryScores" JSONB,
    "isLimited" BOOLEAN NOT NULL DEFAULT false,
    "platformInfo" JSONB,
    "psi" JSONB,
    "shareToken" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "claimTokenHash" TEXT,
    "ipHash" TEXT,
    "notifyEmail" TEXT,
    "notifiedAt" TIMESTAMP(3),
    "llmCostCents" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "apiCostCents" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pdfStatus" "PdfStatus",
    "pdfKey" TEXT,
    "pdfUrl" TEXT,
    "pdfRequestedAt" TIMESTAMP(3),
    "jobId" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditPage" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "pageType" "PageType" NOT NULL,
    "device" "Device" NOT NULL,
    "url" TEXT NOT NULL,
    "finalUrl" TEXT,
    "title" TEXT,
    "httpStatus" INTEGER,
    "screenshotUrls" JSONB NOT NULL,
    "captureKey" TEXT,
    "metrics" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckDefinition" (
    "id" TEXT NOT NULL,
    "category" "CheckCategory" NOT NULL,
    "pageType" "PageType" NOT NULL,
    "method" "CheckMethod" NOT NULL,
    "defaultImpact" INTEGER NOT NULL,
    "defaultEffort" INTEGER NOT NULL,
    "appliesTo" TEXT[],
    "devices" TEXT[],
    "tags" TEXT[],
    "title" TEXT NOT NULL,
    "whyItMatters" TEXT NOT NULL,
    "fixGuideTemplate" JSONB NOT NULL,
    "version" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Finding" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "checkVersion" INTEGER NOT NULL,
    "category" "CheckCategory" NOT NULL,
    "pageType" "PageType" NOT NULL,
    "device" "Device",
    "status" "FindingStatus" NOT NULL,
    "impact" INTEGER NOT NULL,
    "effort" INTEGER NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "priorityScore" DOUBLE PRECISION NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "whyItMatters" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "fixGuide" JSONB NOT NULL,
    "personalizedTitle" TEXT,
    "personalizedWhy" TEXT,
    "estimatedRevenueImpact" JSONB,
    "isAov" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FindingProgress" (
    "findingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" "ProgressState" NOT NULL DEFAULT 'todo',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FindingProgress_pkey" PRIMARY KEY ("findingId","userId")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "auditId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "budgetRange" TEXT,
    "message" TEXT,
    "source" TEXT NOT NULL DEFAULT 'report',
    "status" "LeadStatus" NOT NULL DEFAULT 'new',
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LlmCall" (
    "id" TEXT NOT NULL,
    "auditId" TEXT,
    "checkId" TEXT,
    "promptName" TEXT NOT NULL,
    "promptVersion" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "costCents" DOUBLE PRECISION NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "ok" BOOLEAN NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LlmCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LlmCache" (
    "key" TEXT NOT NULL,
    "promptName" TEXT NOT NULL,
    "promptVersion" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "output" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LlmCache_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Organization_ownerId_idx" ON "Organization"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "Store_domain_key" ON "Store"("domain");

-- CreateIndex
CREATE INDEX "Store_orgId_idx" ON "Store"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "Audit_shareToken_key" ON "Audit"("shareToken");

-- CreateIndex
CREATE INDEX "Audit_storeId_createdAt_idx" ON "Audit"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "Audit_ipHash_createdAt_idx" ON "Audit"("ipHash", "createdAt");

-- CreateIndex
CREATE INDEX "Audit_userId_createdAt_idx" ON "Audit"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Audit_status_createdAt_idx" ON "Audit"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Audit_expiresAt_idx" ON "Audit"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuditPage_auditId_pageType_device_key" ON "AuditPage"("auditId", "pageType", "device");

-- CreateIndex
CREATE INDEX "Finding_auditId_status_idx" ON "Finding"("auditId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Finding_auditId_checkId_key" ON "Finding"("auditId", "checkId");

-- CreateIndex
CREATE INDEX "FindingProgress_userId_idx" ON "FindingProgress"("userId");

-- CreateIndex
CREATE INDEX "Lead_status_createdAt_idx" ON "Lead"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Lead_auditId_idx" ON "Lead"("auditId");

-- CreateIndex
CREATE INDEX "LlmCall_auditId_idx" ON "LlmCall"("auditId");

-- CreateIndex
CREATE INDEX "LlmCall_createdAt_idx" ON "LlmCall"("createdAt");

-- CreateIndex
CREATE INDEX "LlmCache_createdAt_idx" ON "LlmCache"("createdAt");

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditPage" ADD CONSTRAINT "AuditPage_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Finding" ADD CONSTRAINT "Finding_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Finding" ADD CONSTRAINT "Finding_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "CheckDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FindingProgress" ADD CONSTRAINT "FindingProgress_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "Finding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FindingProgress" ADD CONSTRAINT "FindingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LlmCall" ADD CONSTRAINT "LlmCall_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

