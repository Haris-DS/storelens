/**
 * Starts the local pieces the E2E suite needs besides the web and worker processes:
 *   - the Shopify-like fixture store (from @storelens/checks/testing) on FIXTURE_PORT
 *   - a static file server over the worker's local storage directory on STORAGE_PORT
 *
 * The worker audits `http://<E2E_FIXTURE_HOST>:<FIXTURE_PORT>`; production refuses IP
 * literals and private addresses, so the worker runs with ALLOW_PRIVATE_TARGETS=true and
 * E2E_DNS_OVERRIDE="<host>=127.0.0.1" (test-only settings). See e2e/README.md.
 */
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  FIXTURE_LOGO_PATH,
  builderFixtureProduct,
  startFixtureStore,
} from '@storelens/checks/testing';

const FIXTURE_PORT = Number(process.env.FIXTURE_PORT ?? 4010);
const STORAGE_PORT = Number(process.env.STORAGE_PORT ?? 4011);
const STORAGE_DIR = path.resolve(
  process.env.STORAGE_LOCAL_DIR ?? path.join(import.meta.dirname, '../../../.storage'),
);

/**
 * The store's declared brand, as a Shopify theme publishes it: the site name and an Organization
 * with its logo. The worker reads both from the home page and keeps a copy of the logo, so the
 * report covers show "Fixture Store" and its wordmark.
 */
const BRAND_HEAD = `<meta property="og:site_name" content="Fixture Store">
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Fixture Store',
  logo: `${FIXTURE_LOGO_PATH}?v=1&width=500`,
})}</script>`;

async function main() {
  const store = await startFixtureStore({
    port: FIXTURE_PORT,
    cartDrawer: true,
    home: { socialProof: true, head: BRAND_HEAD },
    product: {
      stickyAtc: true,
      ratingNearTitle: true,
      expressPayments: true,
      shippingNote: 'Free shipping over $75',
      returnsNote: 'Free 30-day returns',
    },
    cart: {
      freeShippingBar: true,
      expressCheckout: true,
      totalsNote: 'Free shipping over $75 · Taxes calculated at checkout',
    },
    collection: { filters: true, sort: true, badges: true },
    // Page-builder product pages (not Dawn), audited by entering their URLs.
    extraProducts: [
      builderFixtureProduct(),
      // A placeholder and a real arrival estimate under the button; savings in dollars.
      builderFixtureProduct(
        {
          productId: 3002,
          noteBelowButton:
            '<p class="eta-note">Delivery date calculated at checkout</p><p class="eta">Order today and it arrives in 3–5 business days.</p>',
          packSavingTexts: ['Save $5', 'Save $20', 'Save $12.50'],
        },
        'daily-greens-delivery-savings',
      ),
      // No purchase form for this product; the only visible submit is another product's.
      builderFixtureProduct(
        {
          productId: 3003,
          purchaseControl: 'absent',
          noteBelowButton: 'Delivery estimate unavailable',
          packSavingTexts: [null, null, null],
          packRegularPrices: ['$43.99', '$224.94', '$69.99'],
        },
        'daily-greens-no-purchase-form',
      ),
    ],
  });

  const types: Record<string, string> = {
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.json': 'application/json',
    '.pdf': 'application/pdf',
  };
  const staticServer = http.createServer((req, res) => {
    const file = path.join(
      STORAGE_DIR,
      decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname),
    );
    if (!file.startsWith(STORAGE_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      'access-control-allow-origin': '*',
    });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => staticServer.listen(STORAGE_PORT, '127.0.0.1', () => r()));

  console.log(`[e2e-stack] fixture store  ${store.origin}`);
  console.log(`[e2e-stack] storage server http://127.0.0.1:${STORAGE_PORT} -> ${STORAGE_DIR}`);
  console.log('[e2e-stack] ready');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
