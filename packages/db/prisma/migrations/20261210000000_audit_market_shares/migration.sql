-- Merchant-reported share of sales/traffic per market (percent), used to rank advice.
ALTER TABLE "Audit" ADD COLUMN "marketShares" JSONB;
