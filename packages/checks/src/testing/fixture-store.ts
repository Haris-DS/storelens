import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  cartPage,
  collectionPage,
  homePage,
  builderProductPage,
  packPickerPage,
  productPage,
  type BuilderProductPageOptions,
  type CartPageOptions,
  type CollectionPageOptions,
  type HomePageOptions,
  type PackPickerPageOptions,
  type ProductPageOptions,
} from './store-builder';

/**
 * A tiny Shopify-like store served over HTTP for worker integration tests and E2E runs.
 * Implements the endpoints the crawler relies on: robots.txt, /products.json,
 * /products/<handle>.js, /cart.js, /cart/add.js (JSON + form POST), /cart, and HTML pages.
 * Cart state is kept per `cart` cookie so a Playwright session behaves like a real store.
 */
export interface FixtureStoreOptions {
  home?: HomePageOptions;
  collection?: CollectionPageOptions;
  product?: ProductPageOptions;
  cart?: CartPageOptions;
  /** Serve a cart drawer on add-to-cart instead of redirecting to /cart. */
  cartDrawer?: boolean;
  /** Shopify default robots.txt (disallows /cart, sort_by …) or permissive. */
  robots?: 'shopify' | 'allow' | 'blockAll' | 'none';
  /** Respond to everything with a Cloudflare-style challenge. */
  botProtected?: boolean;
  /** Respond with the storefront password page. */
  passwordProtected?: boolean;
  /** Artificial delay per response (ms) to test timeouts. */
  latencyMs?: number;
  /** Fixed port (default: random free port). */
  port?: number;
  /**
   * More products, each served at `/products/<handle>` with its own HTML and at
   * `/products/<handle>.js`. They are not listed in /products.json, so an audit reaches one only
   * when the merchant enters its URL.
   */
  extraProducts?: FixtureProduct[];
  /**
   * List a free download before the store's own product in /products.json, as stores do that add a
   * gift to every order.
   */
  freeGiftFirst?: boolean;
}

export interface FixtureProduct {
  handle: string;
  html: string;
  /** The `/products/<handle>.js` body (Shopify's product JSON). */
  json: Record<string, unknown>;
}

/**
 * The page-builder product (`builderProductPage`): a two-bottle pack sold by subscription or as a
 * single purchase, with pack-size cards for other products lower on the page. Its handle is
 * `2-bottles-of-daily-greens` unless another is given.
 */
export function builderFixtureProduct(
  options: BuilderProductPageOptions = {},
  handle = '2-bottles-of-daily-greens',
): FixtureProduct {
  const id = options.productId ?? 3001;
  const title = options.title ?? '2 Bottles of Daily Greens';
  return {
    handle,
    html: builderProductPage({ ...options, productId: id, title }),
    json: {
      id,
      title,
      handle,
      vendor: 'Fixture Store',
      type: 'Supplements',
      price: 4499,
      compare_at_price: null,
      available: true,
      images: ['/img/1.png'],
      media: [{ media_type: 'image' }],
      options: [{ name: 'Flavor', values: ['Original', 'Berry'] }],
      variants: [
        {
          id: id * 10 + 1,
          title: 'Original',
          available: true,
          price: 4499,
          compare_at_price: null,
        },
        { id: id * 10 + 2, title: 'Berry', available: true, price: 4499, compare_at_price: null },
      ],
      description: '<p>Daily greens in a two-bottle pack.</p>',
      tags: [],
    },
  };
}

/**
 * The supplement sold in packs (`packPickerPage`), with the subscription plan its form can submit.
 * Its handle is `magnesium-glycinate` unless another is given.
 */
export function packPickerFixtureProduct(
  options: PackPickerPageOptions = {},
  handle = 'magnesium-glycinate',
  id = 4100,
): FixtureProduct {
  const title = 'Magnesium Glycinate 400 mg';
  return {
    handle,
    html: packPickerPage({ shopifyProductId: id, ...options }),
    json: {
      id,
      title,
      handle,
      vendor: 'Fixture Store',
      type: 'Supplements',
      price: 2895,
      compare_at_price: 3895,
      available: true,
      images: ['/img/1.png', '/img/2.png', '/img/3.png', '/img/4.png'],
      media: [{ media_type: 'image' }],
      options: [{ name: 'Title', values: ['Default Title'] }],
      variants: [
        {
          id: id * 10 + 1,
          title: 'Default Title',
          available: true,
          price: 2895,
          compare_at_price: 3895,
        },
      ],
      requires_selling_plan: false,
      selling_plan_groups: [
        {
          id: 690029,
          name: 'Deliveries',
          options: [{ name: 'Deliver', position: 1, values: ['Every 30 days'] }],
          selling_plans: [
            { id: 690030, name: 'Deliver every 30 days', recurring_deliveries: true },
          ],
        },
      ],
      description: '<p>Magnesium glycinate, 60 capsules per jar.</p>',
      tags: [],
    },
  };
}

/** The free download of `freeGiftFirst`, as /products.json lists it. */
const FREE_GIFT = {
  id: 1900,
  title: 'Evening Routine Workbook',
  handle: 'evening-routine-workbook',
  images: [{ src: '/img/1.png' }],
  variants: [{ id: 19001, title: 'Default Title', available: true, price: '0.00' }],
};

/** Path of the fixture store's logo file (a 339 × 60 PNG wordmark). */
export const FIXTURE_LOGO_PATH = '/cdn/shop/files/fixture-store-logo.png';

let logoBytes: Buffer | null = null;
function fixtureLogo(): Buffer {
  logoBytes ??= readFileSync(new URL('./assets/fixture-store-logo.png', import.meta.url));
  return logoBytes;
}

interface FixtureCartLine {
  id: number;
  quantity: number;
  /** The selling plan the line was added with. */
  plan?: string;
}

/** The parts of a product's JSON that the cart repeats. */
interface FixtureProductJson {
  id: number;
  title: string;
  handle: string;
  price: number;
  variants: { id: number }[];
  selling_plan_groups?: {
    selling_plans: { id: number; name: string; recurring_deliveries: boolean }[];
  }[];
}

export interface FixtureStore {
  origin: string;
  port: number;
  requests: Array<{ method: string; path: string; userAgent: string | undefined }>;
  close(): Promise<void>;
}

const PRODUCT = {
  id: 1001,
  title: 'Everyday Blue Hoodie',
  handle: 'everyday-blue-hoodie',
  vendor: 'Fixture Store',
  type: 'Hoodies',
  price: 4900,
  compare_at_price: null,
  available: true,
  images: ['/img/1.png', '/img/2.png', '/img/3.png', '/img/4.png'],
  media: [
    { media_type: 'image' },
    { media_type: 'image' },
    { media_type: 'image' },
    { media_type: 'image' },
  ],
  options: [{ name: 'Size', values: ['S', 'M', 'L'] }],
  variants: [
    { id: 2001, title: 'S', available: true, price: 4900, compare_at_price: null },
    { id: 2002, title: 'M', available: true, price: 4900, compare_at_price: null },
    { id: 2003, title: 'L', available: false, price: 4900, compare_at_price: null },
  ],
  description: '<p>A soft, heavyweight hoodie for everyday wear.</p>',
  tags: ['bestseller'],
};

const SHOPIFY_ROBOTS = `User-agent: *
Disallow: /admin
Disallow: /cart
Disallow: /checkout
Disallow: /account
Disallow: /collections/*sort_by*
Disallow: /search
`;

const DRAWER_SCRIPT = `<script>
document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || !/\\/cart\\/add/.test(form.action)) return;
  e.preventDefault();
  const id = form.querySelector('[name=id]')?.value;
  const plan = form.querySelector('[name=selling_plan]')?.value;
  await fetch('/cart/add.js', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ id: Number(id), quantity: 1, ...(plan ? { selling_plan: Number(plan) } : {}) }] }) });
  let d = document.querySelector('cart-drawer');
  if (!d) {
    d = document.createElement('cart-drawer');
    d.className = 'cart-drawer';
    d.setAttribute('role', 'dialog');
    d.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:85vw;max-width:420px;background:#fff;box-shadow:-4px 0 24px rgba(0,0,0,.2);padding:16px;z-index:50;overflow:auto';
    d.innerHTML = '<h2>Your cart</h2><p class="cart-item">Everyday Blue Hoodie <span class="price">$49.00</span></p><div class="free-shipping-bar">You are $26.00 away from free shipping!</div><p class="totals">Subtotal $49.00</p><p class="tax-note">Free shipping over $75 · Taxes calculated at checkout</p><button class="btn-primary" name="checkout">Check out</button>';
    document.body.appendChild(d);
  }
});
</script>`;

export async function startFixtureStore(options: FixtureStoreOptions = {}): Promise<FixtureStore> {
  const carts = new Map<string, FixtureCartLine[]>();
  const requests: FixtureStore['requests'] = [];

  const readBody = (req: http.IncomingMessage) =>
    new Promise<string>((resolve) => {
      let data = '';
      req.on('data', (c: Buffer) => {
        data += c.toString();
      });
      req.on('end', () => resolve(data));
    });

  const cartFor = (req: http.IncomingMessage, res: http.ServerResponse): FixtureCartLine[] => {
    const cookie = /(?:^|;\s*)cart=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    let id = cookie;
    if (!id || !carts.has(id)) {
      id = Math.random().toString(36).slice(2);
      carts.set(id, []);
      res.setHeader('set-cookie', `cart=${id}; Path=/`);
    }
    return carts.get(id) ?? [];
  };

  /** The product a variant belongs to, as its /products/<handle>.js describes it. */
  const productOf = (variantId: number): FixtureProductJson =>
    [PRODUCT, ...(options.extraProducts ?? []).map((p) => p.json)]
      .map((p) => p as FixtureProductJson)
      .find((p) => p.variants.some((v) => v.id === variantId)) ?? PRODUCT;

  /** Like Shopify's /cart.js: a line sold on a plan names it, a one-time line leaves it out. */
  const cartJson = (items: FixtureCartLine[]) => ({
    token: 'fixture-token',
    item_count: items.reduce((n, i) => n + i.quantity, 0),
    total_price: items.reduce((n, i) => n + i.quantity * productOf(i.id).price, 0),
    currency: 'USD',
    items: items.map((i) => {
      const product = productOf(i.id);
      const plan = (product.selling_plan_groups ?? [])
        .flatMap((g) => g.selling_plans)
        .find((p) => String(p.id) === i.plan);
      return {
        title: product.title,
        product_title: product.title,
        price: product.price,
        quantity: i.quantity,
        product_id: product.id,
        variant_id: i.id,
        handle: product.handle,
        ...(plan ? { selling_plan_allocation: { price: product.price, selling_plan: plan } } : {}),
      };
    }),
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://fixture');
    requests.push({
      method: req.method ?? 'GET',
      path: url.pathname + url.search,
      userAgent: req.headers['user-agent'],
    });
    if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs));

    const html = (body: string, status = 200) => {
      res.writeHead(status, {
        'content-type': 'text/html; charset=utf-8',
        'x-shopid': '12345',
        'x-shopify-stage': 'production',
      });
      res.end(body);
    };
    const json = (body: unknown, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (options.botProtected) {
      res.writeHead(403, { 'content-type': 'text/html', 'cf-mitigated': 'challenge' });
      res.end(
        '<html><head><title>Just a moment...</title></head><body><div id="cf-browser-verification"></div></body></html>',
      );
      return;
    }
    if (options.passwordProtected && url.pathname !== '/password') {
      res.writeHead(302, { location: '/password' });
      res.end();
      return;
    }

    const extraMatch = /^\/products\/([^/.]+)(\.js|\.json)?$/.exec(url.pathname);
    const extra = extraMatch
      ? options.extraProducts?.find((p) => p.handle === extraMatch[1])
      : undefined;

    switch (true) {
      case extra !== undefined && extraMatch?.[2] !== undefined:
        return json(extraMatch?.[2] === '.json' ? { product: extra.json } : extra.json);
      case extra !== undefined:
        return html(`${extra.html}${options.cartDrawer ? DRAWER_SCRIPT : ''}`);
      case url.pathname === '/password':
        return html(
          '<html><body class="template-password"><form action="/password"><input name="password"></form><p>Powered by Shopify</p></body></html>',
        );
      case url.pathname === '/robots.txt': {
        const mode = options.robots ?? 'shopify';
        if (mode === 'none') return html('Not found', 404);
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end(
          mode === 'shopify'
            ? SHOPIFY_ROBOTS
            : mode === 'blockAll'
              ? 'User-agent: *\nDisallow: /\n'
              : 'User-agent: *\nAllow: /\n',
        );
        return;
      }
      case url.pathname === '/':
        return html(homePage({ ...options.home }));
      case /^\/collections\/[^/]+\/?$/.test(url.pathname):
        return html(collectionPage({ ...options.collection }));
      case url.pathname === '/collections.json':
        return json({ collections: [{ handle: 'hoodies', title: 'Hoodies', products_count: 8 }] });
      case url.pathname === '/products.json':
        return json({ products: [...(options.freeGiftFirst ? [FREE_GIFT] : []), PRODUCT] });
      case url.pathname === `/products/${PRODUCT.handle}.js` ||
        url.pathname === `/products/${PRODUCT.handle}.json`:
        return json(url.pathname.endsWith('.json') ? { product: PRODUCT } : PRODUCT);
      case /^\/products\/[^/]+$/.test(url.pathname):
        return html(
          productPage({
            variants: 'radios',
            ...options.product,
            bodyExtra: `${options.product?.bodyExtra ?? ''}${options.cartDrawer ? DRAWER_SCRIPT : ''}`,
          }),
        );
      case url.pathname === '/cart.js':
        return json(cartJson(cartFor(req, res)));
      case url.pathname === '/cart/add.js' || url.pathname === '/cart/add': {
        const items = cartFor(req, res);
        const body = await readBody(req);
        let id = 2001;
        let plan: string | undefined;
        try {
          const parsed = JSON.parse(body) as {
            items?: Array<{ id: number; selling_plan?: number }>;
            id?: number;
          };
          id = parsed.items?.[0]?.id ?? parsed.id ?? id;
          plan = parsed.items?.[0]?.selling_plan?.toString();
        } catch {
          const form = new URLSearchParams(body);
          if (/^\d+$/.test(form.get('id') ?? '')) id = Number(form.get('id'));
          plan = form.get('selling_plan') || undefined;
        }
        items.push({ id, quantity: 1, ...(plan ? { plan } : {}) });
        if (url.pathname === '/cart/add') {
          res.writeHead(302, { location: '/cart' });
          res.end();
          return;
        }
        return json({ items: [{ id, quantity: 1 }] });
      }
      case url.pathname === '/cart':
        return html(cartPage({ items: Math.max(1, cartFor(req, res).length), ...options.cart }));
      // The store's wordmark (339 × 60 PNG), at the path Shopify serves theme files from. Only
      // pages that declare it (e.g. the E2E stack's home page) point at it.
      case url.pathname === FIXTURE_LOGO_PATH: {
        res.writeHead(200, { 'content-type': 'image/png' });
        res.end(fixtureLogo());
        return;
      }
      case url.pathname.startsWith('/img/'): {
        res.writeHead(200, { 'content-type': 'image/svg+xml' });
        res.end(
          `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="#cde"/></svg>`,
        );
        return;
      }
      default:
        return html('<html><body><h1>Not found</h1></body></html>', 404);
    }
  });

  await new Promise<void>((r) => server.listen(options.port ?? 0, '127.0.0.1', () => r()));
  const port = (server.address() as AddressInfo).port;
  return {
    origin: `http://127.0.0.1:${port}`,
    port,
    requests,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
