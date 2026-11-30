-- AlterTable
ALTER TABLE "Audit" ADD COLUMN     "aiBrief" JSONB,
ADD COLUMN     "targetMarket" TEXT;

-- AlterTable
ALTER TABLE "ShopifyConnection" ADD COLUMN     "pixelKey" TEXT,
ADD COLUMN     "pixels" JSONB,
ADD COLUMN     "scriptTagId" TEXT,
ADD COLUMN     "settings" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyConnection_pixelKey_key" ON "ShopifyConnection"("pixelKey");

