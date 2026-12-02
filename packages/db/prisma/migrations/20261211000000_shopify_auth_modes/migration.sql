-- How a Shopify connection authenticates: OAuth, a pasted Admin API token, or Dev Dashboard
-- client credentials (a short-lived token is minted per sync from the encrypted client id/secret).
ALTER TABLE "ShopifyConnection" ADD COLUMN "authMode" TEXT NOT NULL DEFAULT 'oauth';
ALTER TABLE "ShopifyConnection" ADD COLUMN "clientCredentialsEnc" TEXT;
