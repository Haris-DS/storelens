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
  packPickerFixtureProduct,
  productPage,
  startFixtureStore,
  type FixtureProduct,
  type ProductPageOptions,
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

/** An ordinary link to another flavour of the protein powder. */
const chocolateLink = { handle: 'daily-protein-powder-chocolate', text: 'Prefer chocolate?' };

/**
 * The selling-plan fields of `/products/<handle>.js`, in the shape Shopify documents: one group
 * with the given plan, or no group. Pages without them leave the product's plans unknown.
 */
function sellingPlans(plan: { id: number; name: string; recurring: boolean } | null) {
  return {
    requires_selling_plan: false,
    selling_plan_groups: plan
      ? [
          {
            id: 690000,
            name: 'Purchase options',
            options: [{ name: 'Delivery', position: 1, values: [plan.name] }],
            selling_plans: [
              {
                id: plan.id,
                name: plan.name,
                description: null,
                options: [{ name: 'Delivery', position: 1, value: plan.name }],
                recurring_deliveries: plan.recurring,
              },
            ],
          },
        ]
      : [],
  };
}

/** Vanilla's own subscription plan: the one its purchase options submit. */
const vanillaPlan = sellingPlans({ id: 690001, name: 'Delivered monthly', recurring: true });
const noPlans = sellingPlans(null);

/**
 * A Dawn product page for a protein powder (prices in cents), with a "You may also like" card for
 * another product that is on sale and offers subscribe & save.
 */
function proteinProduct(
  handle: string,
  id: number,
  price: number,
  compareAtPrice: number | null,
  options: ProductPageOptions,
  planFields: object = {},
): FixtureProduct {
  const title = options.title ?? 'Daily Protein Powder';
  return {
    handle,
    html: productPage({
      title,
      description: '<p>Whey protein, 30 servings per tub.</p>',
      recommendationCard: 'dawn',
      ...options,
    }),
    json: {
      id,
      title,
      handle,
      vendor: 'Fixture Store',
      type: 'Supplements',
      price,
      compare_at_price: compareAtPrice,
      available: true,
      images: ['/img/1.png', '/img/2.png', '/img/3.png', '/img/4.png'],
      media: [1, 2, 3, 4].map(() => ({ media_type: 'image' })),
      options: [{ name: 'Title', values: ['Default Title'] }],
      variants: [
        {
          id: id * 10 + 1,
          title: 'Default Title',
          available: true,
          price,
          compare_at_price: compareAtPrice,
        },
      ],
      description: '<p>Whey protein, 30 servings per tub.</p>',
      tags: [],
      ...planFields,
    },
  };
}

/** Vanilla's own purchase options, outside its buy form and beside a picture link to Chocolate. */
const ownOptions: ProductPageOptions = {
  subscriptionOffer: 'Subscribe &amp; save 10%',
  purchaseDetailsSection: 'offer',
  alternativeLink: { handle: 'chocolate-protein', text: 'Prefer chocolate?', picture: true },
};

/** The same options when they name no form: the page does not say whose they are. */
const ownLooseOptions: ProductPageOptions = { ...ownOptions, offerNamesForm: false };

/** Chocolate's text-only card inside Vanilla's own column, with a selector for the given plan. */
const columnCard = (planId: number): ProductPageOptions => ({
  sellingPlanCard: { offer: 'Subscribe &amp; save 15%', bare: true, inColumn: true, planId },
});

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
      // Packs whose form submits a subscription: not said near the button, and said there.
      packPickerFixtureProduct({ closingText: 'Free shipping, cancel anytime.' }),
      packPickerFixtureProduct({ offerVisible: true }, 'magnesium-glycinate-offer', 4101),
      // The same form beside plain “One-time purchase” text, under a price per day; and with
      // options that really switch between the two.
      packPickerFixtureProduct(
        {
          noteAboveButton: 'One-time purchase',
          priceUnderTitle: '<div class="product-price">$0.97/day</div>',
        },
        'magnesium-glycinate-one-time-text',
        4102,
      ),
      packPickerFixtureProduct(
        { buyingOptions: { script: 'works' } },
        'magnesium-glycinate-one-time-switch',
        4103,
      ),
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
      // Not on sale and no subscription of its own; the recommended product has both.
      proteinProduct('daily-protein-powder', 3004, 7900, null, { price: '$79.00' }),
      // On sale in its product data but without its original price on the page; only the
      // recommended product shows a struck-through price.
      proteinProduct('daily-protein-powder-sale', 3006, 5900, 7900, { price: '$59.00' }),
      // On sale with its own subscription option, next to the same recommendation.
      proteinProduct('daily-protein-powder-offers', 3005, 5900, 7900, {
        price: '$59.00',
        compareAtPrice: '$79.00',
        savingsText: 'Save 25%',
        subscriptionOffer: 'Subscribe &amp; save 10%',
      }),
      // Price, original price and subscription offer in a purchase-details section of their own,
      // apart from the title and the buy form: alone, with an ordinary link to another flavour,
      // and with that link next to a page builder's "Customers also bought" card.
      ...(
        [
          ['daily-protein-powder-details', 3007, null, null],
          ['daily-protein-powder-details-link', 3008, chocolateLink, null],
          ['daily-protein-powder-details-card', 3009, chocolateLink, 'plain'],
        ] as const
      ).map(([handle, id, alternativeLink, recommendationCard]) =>
        proteinProduct(handle, id, 5900, 7900, {
          price: '$59.00',
          compareAtPrice: '$79.00',
          subscriptionOffer: 'Subscribe &amp; save 10%',
          purchaseDetailsSection: true,
          alternativeLink,
          recommendationCard,
        }),
      ),
      // Vanilla Protein, sold once only, above an unlabelled card for Chocolate Protein that holds
      // Chocolate's own subscription selector: without and with visible subscription copy, and
      // next to a subscription of Vanilla's own.
      ...(
        [
          ['vanilla-protein', 3010, null, null],
          ['vanilla-protein-card-offer', 3011, 'Subscribe &amp; save 15%', null],
          [
            'vanilla-protein-own-offer',
            3012,
            'Subscribe &amp; save 15%',
            'Subscribe &amp; save 10%',
          ],
        ] as const
      ).map(([handle, id, offer, subscriptionOffer]) =>
        proteinProduct(handle, id, 4900, null, {
          title: 'Vanilla Protein',
          price: '$49.00',
          recommendationCard: null,
          subscriptionOffer,
          sellingPlanCard: { offer },
        }),
      ),
      // Pages whose capture does not settle whose the subscription is: Chocolate's text-only card
      // inside Vanilla's own column, Vanilla's own options beside a picture link that name no form
      // (and the same options naming it, which settles it), and Vanilla's buy form missing.
      ...(
        [
          [
            'vanilla-protein-column-card',
            3013,
            {
              sellingPlanCard: { offer: 'Subscribe &amp; save 15%', bare: true, inColumn: true },
            },
          ],
          ['vanilla-protein-flavour-link', 3014, ownLooseOptions],
          ['vanilla-protein-flavour-link-form', 3015, ownOptions],
          [
            'vanilla-protein-no-form',
            3016,
            { purchaseForm: false, sellingPlanCard: { offer: null } },
          ],
          [
            'vanilla-protein-no-form-offer',
            3017,
            { purchaseForm: false, sellingPlanCard: { offer: 'Subscribe &amp; save 15%' } },
          ],
        ] as [string, number, ProductPageOptions][]
      ).map(([handle, id, options]) =>
        proteinProduct(handle, id, 4900, null, {
          title: 'Vanilla Protein',
          price: '$49.00',
          recommendationCard: null,
          ...options,
        }),
      ),
      // Vanilla on sale in its product data but without its original price on the page; only
      // Chocolate's card shows a struck-through price.
      proteinProduct('vanilla-protein-sale', 3018, 4900, 5900, {
        title: 'Vanilla Protein',
        price: '$49.00',
        recommendationCard: null,
        sellingPlanCard: { offer: null },
      }),
      // The same unclear layouts with Shopify's selling plans in the product data. In order:
      // Vanilla's own options submit its plan; Chocolate's card submits a plan Vanilla does not
      // have, while Vanilla has one of its own, and while it has none; Chocolate's card submits a
      // plan both products share; an app's own field, which Shopify's data says nothing about.
      ...(
        [
          ['vanilla-protein-plan-flavour-link', 3019, ownLooseOptions, vanillaPlan],
          ['vanilla-protein-plan-column-card', 3020, columnCard(690015), vanillaPlan],
          ['vanilla-protein-no-plan-column-card', 3021, columnCard(690015), noPlans],
          ['vanilla-protein-shared-plan-column-card', 3022, columnCard(690001), vanillaPlan],
          [
            'vanilla-protein-no-plan-app-option',
            3023,
            { ...ownLooseOptions, subscriptionField: 'properties[_autoship]' },
            noPlans,
          ],
          // No unclear option: a plan the page does not show, a plan on a page whose buy form is
          // missing, no plan and no option, and a pre-order plan in Vanilla's own form.
          ['vanilla-protein-plan-not-shown', 3024, {}, vanillaPlan],
          ['vanilla-protein-plan-no-form', 3025, { purchaseForm: false }, vanillaPlan],
          ['vanilla-protein-no-plan', 3026, {}, noPlans],
          [
            'vanilla-protein-pre-order',
            3027,
            { subscriptionOffer: 'Pre-order, ships in May' },
            sellingPlans({ id: 690001, name: 'Pre-order', recurring: false }),
          ],
        ] as [string, number, ProductPageOptions, object][]
      ).map(([handle, id, options, planFields]) =>
        proteinProduct(
          handle,
          id,
          4900,
          null,
          {
            title: 'Vanilla Protein',
            price: '$49.00',
            recommendationCard: null,
            ...options,
          },
          planFields,
        ),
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
