-- Other countries the merchant sells to or split-tests in (each reported separately).
ALTER TABLE "Audit" ADD COLUMN "additionalMarkets" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
