-- CreateTable
CREATE TABLE "StoreScan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "productCount" INTEGER NOT NULL,
    "truncated" BOOLEAN NOT NULL DEFAULT false,
    "summary" JSONB NOT NULL,
    "products" JSONB NOT NULL,
    "collections" JSONB NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreScan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreScan_userId_domain_scannedAt_idx" ON "StoreScan"("userId", "domain", "scannedAt");

-- AddForeignKey
ALTER TABLE "StoreScan" ADD CONSTRAINT "StoreScan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row level security (every table; the app connects with a privileged role).
ALTER TABLE "StoreScan" ENABLE ROW LEVEL SECURITY;
