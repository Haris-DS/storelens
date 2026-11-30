-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('trialing', 'active', 'past_due', 'canceled', 'expired');

-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('month', 'year');

-- CreateEnum
CREATE TYPE "PlanRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'canceled');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "status" "UserStatus" NOT NULL DEFAULT 'active';

-- CreateTable
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "priceMonthlyCents" INTEGER,
    "priceYearlyCents" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "limits" JSONB NOT NULL,
    "features" JSONB NOT NULL,
    "highlights" JSONB NOT NULL DEFAULT '[]',
    "highlighted" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "stripePriceMonthlyId" TEXT,
    "stripePriceYearlyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL,
    "interval" "BillingInterval" NOT NULL DEFAULT 'month',
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "updatedByAdminId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "interval" "BillingInterval" NOT NULL DEFAULT 'month',
    "status" "PlanRequestStatus" NOT NULL DEFAULT 'pending',
    "message" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_userId_key" ON "Subscription"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_stripeSubscriptionId_key" ON "Subscription"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_planId_status_idx" ON "Subscription"("planId", "status");

-- CreateIndex
CREATE INDEX "PlanRequest_status_createdAt_idx" ON "PlanRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PlanRequest_userId_idx" ON "PlanRequest"("userId");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanRequest" ADD CONSTRAINT "PlanRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanRequest" ADD CONSTRAINT "PlanRequest_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row-level security: every new table stays closed to Supabase's Data API (see the
-- 20261130000000_p0_security migration; enforced by packages/db/test/rls.test.ts).
ALTER TABLE "Plan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlanRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlatformSetting" ENABLE ROW LEVEL SECURITY;

-- Initial plans. Prices are intentionally NULL ("Pricing coming soon") until set in the admin
-- dashboard. Limits/features use the PlanLimits/PlanFeatures shapes from @storelens/shared.
-- Highlights only describe features that exist in the product.
INSERT INTO "Plan" ("id", "name", "tagline", "description", "sortOrder", "limits", "features", "highlights", "highlighted", "updatedAt") VALUES
('basic', 'Basic', 'For small stores getting started',
 'Essential conversion, speed, SEO and UX checks with a prioritized issue list.', 1,
 '{"auditsPerMonth":5,"storesPerMonth":1,"historyDays":30}',
 '{"pdfExport":false,"demographics":false,"markets":false,"revenueEstimates":false}',
 '["5 store audits per month","1 store","CRO, UX, performance, SEO and trust checks","Issues prioritized Critical to Low","Evidence and fix guidance for every finding","30-day audit history"]',
 false, CURRENT_TIMESTAMP),
('premium', 'Premium', 'For growing Shopify businesses',
 'The full audit plus audience, market and revenue intelligence and PDF reports.', 2,
 '{"auditsPerMonth":25,"storesPerMonth":3,"historyDays":365}',
 '{"pdfExport":true,"demographics":true,"markets":true,"revenueEstimates":true}',
 '["25 store audits per month","Up to 3 stores","Everything in Basic","Audience & demographic hypotheses with actions","Country playbooks and local payment checks","Revenue opportunity estimates from your own metrics","Downloadable PDF reports","12-month audit history"]',
 true, CURRENT_TIMESTAMP),
('ultra', 'Ultra', 'For agencies and multi-store teams',
 'High-volume audits across many stores with every intelligence feature.', 3,
 '{"auditsPerMonth":100,"storesPerMonth":25,"historyDays":null}',
 '{"pdfExport":true,"demographics":true,"markets":true,"revenueEstimates":true}',
 '["100 store audits per month","Up to 25 stores","Everything in Premium","Client-ready PDF reports","Unlimited audit history","Early access to new features"]',
 false, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- Platform settings (editable in the admin dashboard).
INSERT INTO "PlatformSetting" ("key", "value", "updatedAt") VALUES
('signup', '{"planId":"premium","trialDays":14}', CURRENT_TIMESTAMP),
('freeTier', '{"auditsPerMonth":2,"storesPerMonth":1,"historyDays":30}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
