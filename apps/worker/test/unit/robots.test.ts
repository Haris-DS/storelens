import { describe, expect, it } from 'vitest';
import type { SafeFetchResult, SafeHttpClient } from '../../src/net/http.js';
import { loadRobotsPolicy } from '../../src/services/robots.js';

const SHOPIFY_ROBOTS = `# we use Shopify as our ecommerce platform
User-agent: *
Disallow: /admin
Disallow: /cart
Disallow: /orders
Disallow: /checkouts/
Disallow: /checkout
Disallow: /carts
Disallow: /account
Disallow: /collections/*sort_by*
Disallow: /*/collections/*sort_by*
Disallow: /collections/*+*
Disallow: /collections/*%2B*
Disallow: /collections/*%2b*
Disallow: /*/collections/*+*
Disallow: /blogs/*+*
Disallow: /*design_theme_id*
Disallow: /*preview_theme_id*
Disallow: /policies/
Disallow: /*/policies/
Disallow: /*/*?*ls=*&ls=*
Disallow: /*/*?*ls%3D*%3Fls%3D*
Disallow: /*/*?*ls%3d*%3fls%3d*
Disallow: /search
Allow: /search/
Disallow: /apple-app-site-association
Disallow: /.well-known/shopify/monorail
Disallow: /cdn/wpm/*.js
Disallow: /recommendations/products
Disallow: /*/recommendations/products
Sitemap: https://store.example/sitemap.xml
`;

function http(body: string | null, status = 200): SafeHttpClient {
  return {
    async fetch(url: string): Promise<SafeFetchResult> {
      if (body === null) throw new Error('network');
      return {
        url,
        finalUrl: url,
        status,
        headers: {},
        body,
        truncated: false,
        redirects: [],
        contentType: 'text/plain',
        durationMs: 1,
      };
    },
    async close() {},
  } as unknown as SafeHttpClient;
}

const UA = 'Mozilla/5.0 (compatible; StoreLensBot/1.0; +https://storelens.app/bot)';

describe('loadRobotsPolicy', () => {
  it('honors Shopify default rules except the cart exception, never /checkout', async () => {
    const policy = await loadRobotsPolicy('https://store.example', http(SHOPIFY_ROBOTS), UA);
    expect(policy.loaded).toBe(true);
    expect(policy.homepageDisallowed).toBe(false);
    expect(policy.canFetch('https://store.example/')).toBe(true);
    expect(policy.canFetch('https://store.example/products/x')).toBe(true);
    expect(policy.canFetch('https://store.example/collections/all?sort_by=best-selling')).toBe(
      false,
    );
    expect(policy.canFetch('https://store.example/search?q=x')).toBe(false);
    // ADR-010 exceptions
    expect(policy.canFetch('https://store.example/cart')).toBe(true);
    expect(policy.canFetch('https://store.example/cart.js')).toBe(true);
    expect(policy.canFetch('https://store.example/cart/add.js')).toBe(true);
    // never
    expect(policy.canFetch('https://store.example/checkout')).toBe(false);
    expect(policy.canFetch('https://store.example/account')).toBe(false);
  });
  it('allows everything (except never-paths) when robots.txt is missing or unreachable', async () => {
    const missing = await loadRobotsPolicy('https://store.example', http('', 404), UA);
    expect(missing.loaded).toBe(false);
    expect(missing.canFetch('https://store.example/collections/all?sort_by=best-selling')).toBe(
      true,
    );
    expect(missing.canFetch('https://store.example/checkout')).toBe(false);
    const down = await loadRobotsPolicy('https://store.example', http(null), UA);
    expect(down.loaded).toBe(false);
  });
  it('detects a homepage block for our bot specifically', async () => {
    const policy = await loadRobotsPolicy(
      'https://store.example',
      http('User-agent: StoreLensBot\nDisallow: /\n'),
      UA,
    );
    expect(policy.homepageDisallowed).toBe(true);
  });
});
