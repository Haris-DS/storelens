-- Report pack: per-type companion PDFs, the store brand read at audit time and an admin name
-- override. Additive only: a new enum, a new table and two nullable columns.
CREATE TYPE "ReportDocumentType" AS ENUM ('roadmap', 'findings', 'experiments', 'technical');

ALTER TABLE "Audit" ADD COLUMN "brand" JSONB;

ALTER TABLE "Store" ADD COLUMN "brandName" TEXT;

CREATE TABLE "AuditDocument" (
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

CREATE UNIQUE INDEX "AuditDocument_auditId_type_key" ON "AuditDocument"("auditId", "type");

ALTER TABLE "AuditDocument" ADD CONSTRAINT "AuditDocument_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row level security (every table; the app connects with a privileged role).
ALTER TABLE "AuditDocument" ENABLE ROW LEVEL SECURITY;
