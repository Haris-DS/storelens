-- The exact store page a merchant pasted (product/collection links are audited as that page).
ALTER TABLE "Audit" ADD COLUMN "entryUrl" TEXT;
