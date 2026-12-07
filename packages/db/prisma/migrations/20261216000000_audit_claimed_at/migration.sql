-- Decision D5: an audit its anonymous creator claimed by confirming their email (the email
-- gate) shows in full to its owner, whatever their plan. Additive: a nullable column.
ALTER TABLE "Audit" ADD COLUMN "claimedAt" TIMESTAMP(3);

-- Backfill: an audit created before its owner's account existed was run anonymously and then
-- claimed through the email gate. No rows are deleted and no other column changes.
UPDATE "Audit" AS a
SET "claimedAt" = u."createdAt"
FROM "User" AS u
WHERE a."userId" = u."id"
  AND a."createdAt" < u."createdAt"
  AND a."claimedAt" IS NULL;
