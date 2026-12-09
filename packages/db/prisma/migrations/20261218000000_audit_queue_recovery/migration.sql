-- Audit queue recovery (ADR-016). Additive only: two new columns, no existing data changes.
-- "attempts" counts worker runs per audit and fences each run's writes; "lastHeartbeatAt" tells
-- the web app and the reconciler whether a worker is still running the audit.
--
-- Both columns are metadata-only changes (a constant default, no table rewrite), but adding them
-- needs a brief exclusive lock on "Audit". Prisma runs a migration's statements one by one, not
-- in one transaction, so:
-- - one ALTER adds both columns: it applies completely or not at all;
-- - lock_timeout makes it give up after 10 seconds instead of waiting behind a long transaction
--   while every other query on "Audit" queues behind it. If it gives up, the deploy fails and
--   nothing changed: mark it rolled back and deploy again (docs/DEPLOY.md, "If a migration fails").
SET lock_timeout = '10s';

ALTER TABLE "Audit"
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastHeartbeatAt" TIMESTAMP(3);

RESET lock_timeout;
