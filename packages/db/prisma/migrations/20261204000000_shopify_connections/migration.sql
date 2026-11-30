-- CreateEnum
CREATE TYPE "ShopifyConnectionStatus" AS ENUM ('active', 'uninstalled', 'error');

-- CreateTable
CREATE TABLE "ShopifyConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "accessTokenEnc" TEXT NOT NULL,
    "scopes" TEXT NOT NULL,
    "status" "ShopifyConnectionStatus" NOT NULL DEFAULT 'active',
    "shopName" TEXT,
    "primaryDomain" TEXT,
    "currency" TEXT,
    "planName" TEXT,
    "themeName" TEXT,
    "snapshot" JSONB,
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "installedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopifyConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopifyConnection_shopDomain_idx" ON "ShopifyConnection"("shopDomain");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyConnection_userId_shopDomain_key" ON "ShopifyConnection"("userId", "shopDomain");

-- AddForeignKey
ALTER TABLE "ShopifyConnection" ADD CONSTRAINT "ShopifyConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row level security (every table; the app connects with a privileged role).
ALTER TABLE "ShopifyConnection" ENABLE ROW LEVEL SECURITY;
