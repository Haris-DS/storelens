import type { ElementSnapshot, ProductSummary } from '@storelens/shared';
import type { PageView } from '../../context';
import { defineCheck, result } from '../../define-check';
import {
  countPrices,
  isCompareAtPrice,
  isPlainPrice,
  isStruck,
  looksLikePrice,
  parsePrice,
  PRICE_RE_GLOBAL,
  SAVINGS_RE,
  sellingAmountsIn,
  unitAmountsIn,
} from '../../lib/prices';
import {
  belongsToOtherProduct,
  ownProductText,
  primaryAddToCart,
  productTitle,
} from '../../lib/shopify';

/** Where themes put the price of the product itself. */
const PRICE_SELECTOR =
  '.price__regular .price-item--regular, .price-item--sale, .price__sale .price-item--sale, .product__price, .product-price, [itemprop="price"], .price .money, .product-single__price, .price__current, .current-price';

/** An amount with no currency, or one that is not in the list this code knows: "29.95", "৳ 1,200". */
const BARE_AMOUNT_RE =
  /^(?:from\s+)?(?:[^\p{L}\d]{1,3}|\p{L}{1,4}\.?)?\s?(\d[\d.,\s]*)(?:[^\p{L}\d]{1,3}|\p{L}{1,4}\.?)?$/iu;

/** The product's price as a text writes it, with or without a currency. */
function priceInText(text: string, price: number): string | undefined {
  const written = Array.from(text.matchAll(PRICE_RE_GLOBAL)).map((m) => m[0]);
  const digits = price.toFixed(2).replace('.', '[.,]');
  return (
    written.find((t) => parsePrice(t) === price) ??
    new RegExp(`(?<![\\d.,])${digits}(?!\\d)`).exec(text)?.[0]
  );
}

interface ShownPrice {
  el: ElementSnapshot;
  /** In major units; null when the text states no amount this check can read. */
  amount: number | null;
  /** The element shows the price and nothing else. */
  plain: boolean;
  /** Lower is more certainly the product's price. */
  rank: number;
}

/**
 * The elements that can show what the product costs, best first. The same rules apply wherever the
 * price was found: a price per day, a saving, a shipping threshold, a crossed-out price and other
 * products' prices never count, whatever the element is called.
 */
function shownPrices(page: PageView, product: ProductSummary | undefined): ShownPrice[] {
  const productPrice = product ? product.price / 100 : undefined;
  const short = (e: ElementSnapshot) => e.text.length <= 40;
  const around = (e: ElementSnapshot) => page.ancestorsOf(e).filter(short);
  const named = new Set(page.selectVisible(PRICE_SELECTOR).map((e) => e.idx));
  const struck = page.elements.filter((e) => e.visible && isStruck(e) && looksLikePrice(e.text));
  /** The amounts an element holds only inside a part of it that is crossed out. */
  const struckInside = (e: ElementSnapshot) =>
    struck
      .filter((s) => page.ancestorsOf(s).some((a) => a.idx === e.idx))
      .map((s) => parsePrice(s.text));

  const out: (ShownPrice & { order: number })[] = [];
  for (const e of page.elements) {
    if (!e.visible || belongsToOtherProduct(page, e)) continue;
    const isNamed = named.has(e.idx);
    const inNamed = isNamed || page.ancestorsOf(e).some((a) => named.has(a.idx));
    const readable = looksLikePrice(e.text);
    // A price element in a currency this code does not know still shows a price, unless its words
    // are about a saving or a unit.
    const bare =
      isNamed && !readable && /\d/.test(e.text) && !/%|\/|\b(?:per|save|off)\b/i.test(e.text);
    if (!bare && !(readable && (isNamed || short(e)))) continue;

    const old = struckInside(e);
    const digits = bare ? BARE_AMOUNT_RE.exec(e.text.trim())?.[1] : undefined;
    const amounts = bare
      ? [digits === undefined ? null : parsePrice('$' + digits.trim())]
      : sellingAmountsIn(e.text, productPrice).filter((a) => !old.includes(a));
    const amount = amounts.find((a) => a !== null && a === productPrice) ?? amounts[0];
    if (amount === undefined) continue;
    // "$0.97" and "/day" are often elements of their own inside the words around them, and so are
    // "SAVE" and "$10".
    const partOfWords = around(e).some(
      (a) =>
        amount !== null &&
        (unitAmountsIn(a.text, productPrice).includes(amount) ||
          (countPrices(a.text) === 1 && sellingAmountsIn(a.text, productPrice).length === 0)),
    );
    if (partOfWords || isStruck(e) || around(e).some(isStruck)) continue;
    // The old price by the product's own data, whatever it looks like.
    if (
      amount !== null &&
      product?.compareAtPrice &&
      product.compareAtPrice > product.price &&
      Math.round(amount * 100) === product.compareAtPrice
    )
      continue;

    const plain = bare ? digits !== undefined : isPlainPrice(e.text);
    // Class names such as `regular-price` mark the old price on some themes and the only price on
    // others, so they only decide when nothing better is there.
    const oldByName =
      isCompareAtPrice(e) ||
      around(e).some((a) => countPrices(a.text) === 1 && isCompareAtPrice(a));
    const matches = amount !== null && amount === productPrice;
    out.push({
      el: e,
      amount,
      plain,
      rank:
        (inNamed ? 0 : 4) +
        (plain ? 0 : 2) +
        (matches ? 0 : 1) +
        (e.fixedAncestor || (!inNamed && page.inChrome(e)) ? 8 : 0) +
        (oldByName && !matches ? 16 : 0),
      // Named elements keep the page's order; elsewhere the largest text is the likeliest price.
      order: inNamed ? e.idx : 1_000_000 - (e.fontSizePx ?? 0) * 1_000 + Math.min(e.idx, 999),
    });
  }
  return out.sort((a, b) => a.rank - b.rank || a.order - b.order);
}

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
  version: 5,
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
    const own = (e: ElementSnapshot) => !belongsToOtherProduct(page, e);
    const productPrice = product ? product.price / 100 : undefined;
    const prices = shownPrices(page, product);
    const main = prices[0];

    if (!main) {
      // Amounts that are shown but do not say what the product costs, each in its smallest element.
      const innermost = (els: ElementSnapshot[]) =>
        els.filter((e) => !els.some((o) => page.ancestorsOf(o).some((a) => a.idx === e.idx)));
      const amounts = page.elements.filter(
        (e) =>
          e.visible && e.text.length <= 40 && looksLikePrice(e.text) && own(e) && !page.inChrome(e),
      );
      const unit = innermost(
        amounts.filter((e) => unitAmountsIn(e.text, productPrice).length > 0),
      )[0];
      const inText =
        amounts.length > 0 && productPrice !== undefined
          ? priceInText(ownProductText(page), productPrice)
          : undefined;
      if (inText) {
        return result.warning(
          [
            page.evidenceText(
              inText,
              `The price “${inText}” appears only inside other text, not as a price of its own.`,
            ),
            ...(unit
              ? [page.evidenceFor(unit, `The price that stands out is per unit: “${unit.text}”.`)]
              : []),
          ],
          { summary: 'The full price appears only inside other text.', vars },
        );
      }
      if (unit) {
        return result.fail(
          [
            page.evidenceFor(
              unit,
              `The only price shown is per unit: “${unit.text}”. What the product costs in total was not found.`,
            ),
          ],
          { summary: 'Only a unit price is shown, not what the product costs.', vars },
        );
      }
      const other = innermost(amounts)[0];
      return result.fail(
        [
          other
            ? page.evidenceFor(
                other,
                `No current price was found. The only amount shown is “${other.text}”, ${
                  isStruck(other) || page.ancestorsOf(other).some(isStruck)
                    ? 'which is crossed out'
                    : 'which is not what the product costs'
                }.`,
              )
            : title
              ? page.evidenceFor(title, 'No price was found near the product title.')
              : page.evidenceMissing('No price was found on the product page.'),
        ],
        {
          summary: 'Price not found.',
          vars,
        },
      );
    }
    const mainPrice = main.el;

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
      ? [mainPrice, ...prices.filter((p) => p.plain && !p.el.fixedAncestor).map((p) => p.el)].some(
          (e) => Math.abs(e.box.y - atc.box.y) <= 500,
        )
      : true;

    // On sale? A compare-at price is one short price, not a section that holds prices, nor the
    // current price under a class name such as `regular-price`.
    const compareEls = page.elements.filter(
      (e) =>
        e.visible &&
        e.text.length <= 40 &&
        countPrices(e.text) === 1 &&
        own(e) &&
        isCompareAtPrice(e) &&
        e.idx !== mainPrice.idx &&
        !page.ancestorsOf(e).some((a) => a.idx === mainPrice.idx) &&
        !page.ancestorsOf(mainPrice).some((a) => a.idx === e.idx),
    );
    const compareEl = compareEls.find(isStruck) ?? compareEls[0];
    const onSale = product
      ? product.compareAtPrice !== null && product.compareAtPrice > product.price
      : compareEl !== undefined;
    const savings = page.elements.find(
      (e) => e.visible && e.text.length <= 30 && SAVINGS_RE.test(e.text) && own(e),
    );

    if (compareEl)
      evidence.push(
        page.evidenceFor(
          compareEl,
          `Original price shown${isStruck(compareEl) ? ' struck through' : ''}: “${compareEl.text}”.`,
        ),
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
      main.amount !== null &&
      (parsePrice(compareEl.text) ?? 0) <= main.amount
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
