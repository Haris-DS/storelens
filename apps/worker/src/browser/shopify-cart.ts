import type { Page } from 'playwright';
import {
  CartStateSchema,
  ProductSummarySchema,
  SELLING_PLANS_MAX,
  type CartState,
  type ProductSummary,
  type SellingPlans,
} from '@storelens/shared';
import { z } from 'zod';

const ShopifyProductJsonSchema = z.object({
  id: z.number().optional(),
  title: z.string(),
  handle: z.string(),
  vendor: z.string().optional(),
  type: z.string().optional(),
  description: z.string().optional(),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
  price: z.number().optional(),
  compare_at_price: z.number().nullable().optional(),
  available: z.boolean().optional(),
  images: z.array(z.string()).optional(),
  media: z.array(z.object({ media_type: z.string().optional() })).optional(),
  options: z
    .array(
      z.union([z.string(), z.object({ name: z.string(), values: z.array(z.string()).optional() })]),
    )
    .optional(),
  variants: z
    .array(
      z.object({
        id: z.number(),
        available: z.boolean().optional(),
        price: z.number().optional(),
        compare_at_price: z.number().nullable().optional(),
        title: z.string().optional(),
      }),
    )
    .optional(),
  // Malformed selling plans leave that field unknown; they never cost the rest of the product data.
  requires_selling_plan: z.boolean().optional().catch(undefined),
  selling_plan_groups: z
    .array(
      z.object({
        selling_plans: z.array(
          z.object({
            id: z.union([z.number(), z.string()]).optional().catch(undefined),
            name: z.string().optional().catch(undefined),
            recurring_deliveries: z.boolean().optional().catch(undefined),
          }),
        ),
      }),
    )
    .optional()
    .catch(undefined),
});
export type ShopifyProductJson = z.infer<typeof ShopifyProductJsonSchema>;

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** A plan's id as form fields submit it, or null when JSON parsing may have rounded it. */
function sellingPlanId(id: number | string | undefined): string | null {
  if (typeof id === 'number') return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
  return id !== undefined && /^\d{1,20}$/.test(id) ? id : null;
}

/**
 * The product's selling plans. Undefined when the JSON leaves them out or contradicts itself (a
 * required plan, or a group, without any plan): that is unknown, not "no plans".
 */
function toSellingPlans(p: ShopifyProductJson): SellingPlans | undefined {
  const groups = p.selling_plan_groups;
  if (!groups) return undefined;
  const plans = groups.flatMap((g) => g.selling_plans);
  if (plans.length === 0 && (groups.length > 0 || p.requires_selling_plan === true)) {
    return undefined;
  }
  return {
    count: plans.length,
    plans: plans.slice(0, SELLING_PLANS_MAX).map((plan) => ({
      id: sellingPlanId(plan.id),
      name: (plan.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100),
      recurring: plan.recurring_deliveries ?? null,
    })),
  };
}

/** Normalize Shopify's `/products/<handle>.js` JSON into our ProductSummary. */
export function toProductSummary(
  raw: unknown,
): { summary: ProductSummary; firstAvailableVariantId: number | null } | null {
  const parsed = ShopifyProductJsonSchema.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  const variants = p.variants ?? [];
  const available = variants.find((v) => v.available !== false) ?? variants[0];
  const mediaTypes = (p.media ?? []).map((m) => m.media_type ?? 'image');
  const options = (p.options ?? []).map((o) =>
    typeof o === 'string'
      ? { name: o, values: [] }
      : { name: o.name, values: (o.values ?? []).slice(0, 100) },
  );
  const description = p.description ?? '';
  const summary = ProductSummarySchema.parse({
    id: p.id,
    handle: p.handle,
    title: p.title.slice(0, 300),
    vendor: p.vendor,
    productType: p.type,
    price: available?.price ?? p.price ?? 0,
    compareAtPrice: available?.compare_at_price ?? p.compare_at_price ?? null,
    available: p.available ?? variants.some((v) => v.available !== false),
    imageCount: (p.images ?? []).length,
    mediaTypes: mediaTypes.slice(0, 100),
    hasVideo: mediaTypes.some((t) => /video/i.test(t)),
    options: options.slice(0, 3),
    variantCount: variants.length,
    unavailableVariantCount: variants.filter((v) => v.available === false).length,
    descriptionHtmlLength: description.length,
    descriptionText: stripHtml(description).slice(0, 5000),
    tags: (Array.isArray(p.tags)
      ? p.tags
      : (p.tags ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
    ).slice(0, 100),
    sellingPlans: toSellingPlans(p),
  });
  return { summary, firstAvailableVariantId: available?.id ?? null };
}

/** Inside the browser session: `GET /products/<handle>.js`. */
export async function fetchProductJson(page: Page, handle: string): Promise<unknown | null> {
  return page
    .evaluate(async (h) => {
      const res = await fetch(`/products/${h}.js`, { headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      return (await res.json()) as unknown;
    }, handle)
    .catch(() => null);
}

/** Inside the browser session: `POST /cart/add.js` so cookies carry the cart to /cart. */
export async function addToCart(page: Page, variantId: number): Promise<boolean> {
  return page
    .evaluate(async (id) => {
      const res = await fetch('/cart/add.js', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ items: [{ id, quantity: 1 }] }),
      });
      return res.ok;
    }, variantId)
    .catch(() => false);
}

/** Inside the browser session: `GET /cart.js` normalized to CartState. */
export async function fetchCartState(page: Page): Promise<CartState | null> {
  const raw = await page
    .evaluate(async () => {
      const res = await fetch('/cart.js', { headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      return (await res.json()) as unknown;
    })
    .catch(() => null);
  const schema = z.object({
    item_count: z.number(),
    total_price: z.number(),
    currency: z.string(),
    items: z
      .array(
        z.object({
          title: z.string().optional(),
          product_title: z.string().optional(),
          price: z.number().optional(),
          quantity: z.number().optional(),
          product_id: z.number().optional(),
          variant_id: z.number().optional(),
          handle: z.string().optional(),
        }),
      )
      .optional(),
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;
  return CartStateSchema.parse({
    itemCount: c.item_count,
    totalPrice: c.total_price,
    currency: c.currency,
    items: (c.items ?? []).slice(0, 50).map((i) => ({
      title: (i.product_title ?? i.title ?? '').slice(0, 300),
      price: i.price ?? 0,
      quantity: i.quantity ?? 0,
      productId: i.product_id,
      variantId: i.variant_id,
      handle: i.handle,
    })),
  });
}

/**
 * Click the add-to-cart button on the PDP and detect whether a cart drawer / mini-cart opened.
 * Returns the state without navigating away. Never throws.
 */
export async function clickAddToCartAndDetectDrawer(
  page: Page,
): Promise<{ clicked: boolean; drawerOpened: boolean; navigated: boolean }> {
  const before = page.url();
  const button = page
    .locator(
      'form[action*="/cart/add"] button[type="submit"], form[action*="/cart/add"] button[name="add"], button[name="add"], .product-form__submit, [data-add-to-cart]',
    )
    .filter({ hasNot: page.locator('[disabled]') })
    .first();
  if (!(await button.isVisible().catch(() => false)))
    return { clicked: false, drawerOpened: false, navigated: false };

  try {
    await button.scrollIntoViewIfNeeded({ timeout: 3_000 });
    await button.click({ timeout: 5_000 });
  } catch {
    return { clicked: false, drawerOpened: false, navigated: false };
  }

  // Poll for a drawer (themes and cart apps animate in over 0.3–3s) or a navigation.
  let drawerOpened = false;
  for (let waited = 0; waited < 6_000; waited += 500) {
    await page.waitForTimeout(500);
    if (page.url() !== before) return { clicked: true, drawerOpened: false, navigated: true };
    drawerOpened = await page.evaluate(detectOpenDrawer).catch(() => false);
    if (drawerOpened) break;
  }
  return { clicked: true, drawerOpened, navigated: false };
}

/**
 * Runs in the page: find the open cart drawer, tag it with `data-sl-drawer` (the capture scopes
 * drawer checks to it) and return whether one is open. Covers theme drawers, native <dialog>
 * carts and cart apps (Rebuy, Slide Cart, UpCart, …); falls back to any fixed panel on screen
 * whose text reads like a cart.
 */
function detectOpenDrawer(): boolean {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const KNOWN =
    'cart-drawer, .cart-drawer, #CartDrawer, .drawer--cart, .mini-cart, #mini-cart, .minicart, [data-cart-drawer], .cart-popup, .ajaxcart, .side-cart, cart-notification, .cart-notification, dialog[open], [role="dialog"], #rebuy-cart, .rebuy-cart__flyout, [id*="cart" i][class*="drawer" i], [class*="cart-drawer" i], [class*="cart-dialog" i], [class*="side-cart" i], [class*="slide-cart" i], [class*="slidecart" i], [class*="upcart" i], [class*="mini-cart" i], [class*="cart-flyout" i], .drawer, aside';
  const CART_TEXT = /cart|bag|basket|checkout|subtotal/;
  const isOpen = (el: HTMLElement, requirePositioned: boolean): boolean => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number.parseFloat(s.opacity) === 0)
      return false;
    const r = el.getBoundingClientRect();
    const onScreen =
      r.width > 120 && r.height > 120 && r.left < vw && r.right > 0 && r.top < vh && r.bottom > 0;
    if (!onScreen) return false;
    const tag = el.tagName.toLowerCase();
    const positioned =
      s.position === 'fixed' ||
      s.position === 'absolute' ||
      tag === 'cart-drawer' ||
      (tag === 'dialog' && (el as HTMLDialogElement).open);
    return (!requirePositioned || positioned) && CART_TEXT.test((el.innerText || '').toLowerCase());
  };
  const known = Array.from(document.querySelectorAll<HTMLElement>(KNOWN));
  let open = known.find((el) => isOpen(el, true));
  if (!open) {
    // Fallback: a large fixed panel that appeared on screen and mentions the cart.
    open = Array.from(document.querySelectorAll<HTMLElement>('body *')).find((el) => {
      if (getComputedStyle(el).position !== 'fixed') return false;
      const r = el.getBoundingClientRect();
      return (
        r.height > vh * 0.4 &&
        r.width > Math.min(280, vw * 0.6) &&
        isOpen(el, false) &&
        /subtotal|checkout|your (cart|bag)/i.test(el.innerText || '')
      );
    });
  }
  if (!open) return false;
  document.querySelectorAll('[data-sl-drawer]').forEach((n) => n.removeAttribute('data-sl-drawer'));
  open.setAttribute('data-sl-drawer', '1');
  return true;
}
