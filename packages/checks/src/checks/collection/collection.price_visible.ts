import { defineCheck, result } from '../../define-check.js';
import { COMPARE_AT_CLASS_RE, looksLikePrice } from '../../lib/prices.js';

export default defineCheck({
  id: 'collection.price_visible',
  category: 'navigation_discovery',
  pageType: 'collection',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Product cards show the price (and compare-at price when on sale)',
  whyItMatters:
    'Shoppers filter by price in their head before clicking; hidden prices cost clicks, and a visible “was” price makes sale items sell.',
  fixGuide: {
    what: 'Show the price on every product card in collections, and show the compare-at (original) price struck through when a product is discounted.',
    why: 'Price is the first filter every shopper applies. Hiding it until the product page adds a click and a surprise; showing savings on the card drives sale conversions.',
    steps: [
      'Open Online Store → Themes → Customize → Collections → Default collection and select the “Product grid” section.',
      'Enable the card settings “Show price” (and “Show vendor” if useful). In {{themeName}} these may be under Theme settings → Product cards.',
      'Make sure sale items have a Compare-at price set: Products → the product → Pricing → “Compare-at price” higher than Price. Themes strike it through automatically.',
      'Enable the “Sale” badge in Theme settings → Badges (or Product cards) so discounted items are flagged on the card.',
      'On mobile preview, check the price font size is readable (at least 14px) and not truncated.',
    ],
    freeOption: 'Theme card settings and Shopify’s compare-at price field — no app needed.',
    appOption:
      'Not needed. Discount apps (category: discounts) can automate compare-at pricing during sales.',
    measure:
      'Collection → product click-through rate, and conversion rate of products with compare-at prices during sales (Shopify Analytics → Sales by product).',
  },
  evaluate(ctx) {
    const page = ctx.page('collection', 'mobile') ?? ctx.page('collection', 'desktop');
    if (!page) return result.notDetectable('No collection page was captured.');

    const productLinks = page.linksMatching(/\/products\/[^/?#]+/, { visibleOnly: true });
    const products = new Map<string, (typeof productLinks)[number]>();
    for (const l of productLinks) {
      const key = l.href?.split('?')[0] ?? '';
      if (!products.has(key)) products.set(key, l);
    }
    if (products.size === 0)
      return result.notDetectable('No product cards were found on the collection page.');

    const priceEls = page.elements.filter(
      (e) => e.visible && e.text.length <= 40 && looksLikePrice(e.text),
    );
    let priced = 0;
    for (const link of products.values()) {
      if (
        priceEls.some(
          (p) => Math.abs(p.box.y - link.box.y) <= 320 && Math.abs(p.box.x - link.box.x) <= 400,
        )
      )
        priced += 1;
    }

    const compareAt = page.elements.find(
      (e) =>
        e.visible &&
        looksLikePrice(e.text) &&
        (e.tag === 's' ||
          e.tag === 'del' ||
          e.tag === 'strike' ||
          e.classes.some((c) => COMPARE_AT_CLASS_RE.test(c))),
    );
    const saleBadge = page.elements.find(
      (e) =>
        e.visible && /^\s*(sale|-\s?\d+%|\d+%\s*off|save)/i.test(e.text) && e.text.length <= 20,
    );

    const ratio = priced / products.size;
    const firstPrice = priceEls[0];
    const evidence = [];
    if (firstPrice)
      evidence.push(
        page.evidenceFor(firstPrice, `${priced} of ${products.size} product cards show a price.`),
      );
    if (compareAt)
      evidence.push(
        page.evidenceFor(
          compareAt,
          'Compare-at (original) price is shown struck through on sale items.',
        ),
      );

    if (ratio >= 0.8) {
      if (!compareAt && saleBadge) {
        evidence.push(
          page.evidenceFor(
            saleBadge,
            'Items are marked as on sale but no compare-at price is shown on the card.',
          ),
        );
        return result.warning(evidence, {
          summary: 'Prices shown; sale items lack a struck-through compare-at price.',
          impact: 2,
        });
      }
      return result.pass(evidence, {
        summary: `${priced} of ${products.size} cards show a price.`,
      });
    }
    evidence.push(
      page.evidenceMissing(`Only ${priced} of ${products.size} product cards show a price.`),
    );
    if (ratio === 0) return result.fail(evidence, { summary: 'Product cards do not show prices.' });
    return result.warning(evidence, {
      summary: `Only ${priced} of ${products.size} cards show a price.`,
    });
  },
});
