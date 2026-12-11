-- Report pack: per-type companion PDFs, the store brand read at audit time and an admin name
-- override. Additive only: a new enum, a new table and two nullable columns.
--
-- The production deploy applies this while the site is live (scripts/vercel-migrate.mjs), and
-- Prisma runs a migration's statements one by one, not in one transaction. So:
-- - lock_timeout: a statement that needs a lock on "Audit" or "Store" gives up after 10 seconds
--   instead of waiting behind a long transaction while every other query on that table queues
--   behind it;
-- - every statement can run again: if one gives up, the deploy fails with the earlier statements
--   applied. Mark the migration rolled back
--   (`prisma migrate resolve --rolled-back 20261219000000_report_pack`) and deploy again; the
--   second run skips what exists and adds the rest.
SET lock_timeout = '10s';

DO $$
BEGIN
  CREATE TYPE "ReportDocumentType" AS ENUM ('roadmap', 'findings', 'experiments', 'technical');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Audit" ADD COLUMN IF NOT EXISTS "brand" JSONB;

ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "brandName" TEXT;

CREATE TABLE IF NOT EXISTS "AuditDocument" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "type" "ReportDocumentType" NOT NULL,
    "status" "PdfStatus" NOT NULL,
    "storageKey" TEXT,
    "url" TEXT,
    "requestedAt" TIMESTAMP(3),
    "renderedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuditDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AuditDocument_auditId_type_key" ON "AuditDocument"("auditId", "type");

DO $$
BEGIN
  ALTER TABLE "AuditDocument" ADD CONSTRAINT "AuditDocument_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Row level security (every table; the app connects with a privileged role).
ALTER TABLE "AuditDocument" ENABLE ROW LEVEL SECURITY;

RESET lock_timeout;
