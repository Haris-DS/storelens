-- Audit queue recovery (ADR-016). Additive only: two new columns, no existing data changes.
-- "attempts" counts worker runs per audit and fences each run's writes; "lastHeartbeatAt" tells
-- the web app and the reconciler whether a worker is still running the audit.
ALTER TABLE "Audit" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Audit" ADD COLUMN "lastHeartbeatAt" TIMESTAMP(3);
