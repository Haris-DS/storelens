import { defineCheck, result } from '../../define-check';
import {
  isCompareAtPrice,
  isPlainPrice,
  looksLikePrice,
  parsePrice,
  SAVINGS_RE,
  UNIT_PRICE_RE,
} from '../../lib/prices';
import { belongsToOtherProduct, primaryAddToCart, productTitle } from '../../lib/shopify';

export default defineCheck({
  id: 'pdp.price_clarity',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 4,
  title: 'Price is clear, with compare-at price and savings shown on sale items',
  whyItMatters:
    'An unclear or hard-to-find price is a top reason shoppers leave a product page; on sale items, a visible “was” price and savings do the selling.',
  fixGuide: {
    what: 'Show the current price prominently near the title and the add-to-cart button; on discounted products show the original (compare-at) price struck through plus the saving (“Save 20%”).',
    why: 'Shoppers need the price to decide, and the perceived deal is what makes sale items convert. Hiding either costs sales and increases bounce.',
    steps: [
      'Open Online Store → Themes → Customize → Products → Default product and make sure the Price block sits directly under Title (drag to reorder).',
      'In the Price block settings of {{themeName}}, enable “Show sale badge” / “Show savings” and choose “percentage” or “amount” for the badge.',
      'For sale products, go to Products → the product → Pricing and set a Compare-at price higher than the price; themes then strike it through automatically.',
      'Set Theme settings → Typography so the price is at least 18px on mobile and uses the heading or accent color, not grey.',
      'If prices show “From $X” for products with variants, make the variant picker default to the most common variant so a real price shows.',
      'Check that tax/shipping wording near the price (e.g. “Tax included. Shipping calculated at checkout.”) is enabled — Settings → Taxes and duties → “Include tax in prices” controls the text.',
    ],
    freeOption: 'Theme Price block settings and Shopify’s compare-at price field.',
    appOption:
      'Not needed. A discounts app (category: discounts) can automate compare-at prices during promotions.',
    measure:
      'Product page bounce rate and add-to-cart rate; for sale items, the share of sessions that add to cart.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const title = productTitle(page);
    const atc = primaryAddToCart(page);
    const product = ctx.product;
    const vars = product ? { productName: product.title } : undefined;

    // Prices and offers of other products on the page (recommendation, related and pack-size
    // cards) are not this product's.
    const own = (e: (typeof page.elements)[number]) => !belongsToOtherProduct(page, e);
    const priceEls = page.elements.filter(
      (e) => e.visible && e.text.length <= 40 && looksLikePrice(e.text) && own(e),
    );
    // "$1.00/day" is often marked up as a price of its own inside the words around it.
    const perUnit = (e: (typeof page.elements)[number]) =>
      [e, ...page.ancestorsOf(e)].some((a) => a.text.length <= 40 && UNIT_PRICE_RE.test(a.text));
    const crossedOut = (e: (typeof page.elements)[number]) =>
      isCompareAtPrice(e) ||
      page.ancestorsOf(e).some((a) => a.text.length <= 40 && isCompareAtPrice(a));
    // What the product costs: not a saving, a daily price, a shipping threshold or the old price.
    const sellingPrices = priceEls.filter(
      (e) => isPlainPrice(e.text) && !perUnit(e) && !crossedOut(e) && !e.fixedAncestor,
    );
    const bySize = (els: typeof priceEls) =>
      [...els].sort((a, b) => (b.fontSizePx ?? 0) - (a.fontSizePx ?? 0) || a.box.y - b.box.y)[0];
    const mainPrice =
      page
        .selectVisible(
          '.price__regular .price-item--regular, .price-item--sale, .price__sale .price-item--sale, .product__price, .product-price, [itemprop="price"], .price .money, .product-single__price, .price__current, .current-price',
        )
        .find((e) => (looksLikePrice(e.text) || e.text.length > 0) && own(e)) ??
      // A page that sells packs shows a price for each; the product data says which one is meant.
      bySize(
        sellingPrices.filter(
          (e) => product && Math.round((parsePrice(e.text) ?? -1) * 100) === product.price,
        ),
      ) ??
      bySize(sellingPrices) ??
      bySize(priceEls);

    if (!mainPrice) {
      return result.fail(
        [
          title
            ? page.evidenceFor(title, 'No price was found near the product title.')
            : page.evidenceMissing('No price was found on the product page.'),
        ],
        {
          summary: 'Price not found.',
          vars,
        },
      );
    }

    const evidence = [
      page.evidenceFor(
        mainPrice,
        `Price shown: “${mainPrice.text}”${mainPrice.fontSizePx ? ` at ${mainPrice.fontSizePx}px` : ''}.`,
      ),
    ];

    // Near title (within 300px) or near ATC.
    const nearTitle = title ? Math.abs(mainPrice.box.y - title.box.y) <= 300 : true;
    // With packs in rows, the price of each pack leads down to the button.
    const nearAtc = atc
      ? [mainPrice, ...sellingPrices].some((e) => Math.abs(e.box.y - atc.box.y) <= 500)
      : true;

    // On sale? A compare-at price is a short price element, not a section that holds prices.
    const compareEl = page.elements.find(
      (e) =>
        e.visible && e.text.length <= 40 && looksLikePrice(e.text) && own(e) && isCompareAtPrice(e),
    );
    const onSale = product
      ? product.compareAtPrice !== null && product.compareAtPrice > product.price
      : compareEl !== undefined;
    const savings = page.elements.find(
      (e) => e.visible && e.text.length <= 30 && SAVINGS_RE.test(e.text) && own(e),
    );

    if (compareEl)
      evidence.push(
        page.evidenceFor(compareEl, `Original price shown struck through: “${compareEl.text}”.`),
      );
    if (savings) evidence.push(page.evidenceFor(savings, `Savings shown: “${savings.text}”.`));

    const small = (mainPrice.fontSizePx ?? 16) < 15;
    const problems: string[] = [];
    if (!nearTitle) problems.push('the price is far from the title');
    if (!nearAtc) problems.push('the price is far from the add-to-cart button');
    if (small) problems.push(`the price font is only ${mainPrice.fontSizePx}px`);
    if (onSale && !compareEl)
      problems.push('the product is discounted but the original price is not shown');
    if (onSale && compareEl && !savings) problems.push('the saving (amount or %) is not shown');

    if (
      onSale &&
      compareEl &&
      parsePrice(compareEl.text) !== null &&
      parsePrice(mainPrice.text) !== null &&
      (parsePrice(compareEl.text) ?? 0) <= (parsePrice(mainPrice.text) ?? 0)
    ) {
      problems.push('the “original” price is not higher than the sale price');
    }

    if (problems.length === 0) {
      return result.pass(evidence, {
        summary: onSale ? 'Price, original price and savings are clear.' : 'Price is clear.',
        vars,
      });
    }
    const summary = `Price issues: ${problems.join('; ')}.`;
    if (
      problems.some((p) =>
        /original price is not shown|far from the add-to-cart|not higher/.test(p),
      )
    ) {
      return result.fail(evidence, { summary, vars });
    }
    return result.warning(evidence, { summary, vars });
  },
});
