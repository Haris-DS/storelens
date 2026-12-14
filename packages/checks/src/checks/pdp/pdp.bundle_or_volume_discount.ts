import { defineCheck, result } from '../../define-check';
import type { Box, ElementSnapshot } from '@storelens/shared';
import { padBox, type PageView } from '../../context';
import { byPosition, unionBox } from '../../lib/geometry';
import { findVariantControls, primaryAddToCart, productTitle } from '../../lib/shopify';
import { PRICE_RE } from '../../lib/prices';
import {
  BUNDLE_RE,
  SAVING_RE,
  clip,
  packSize,
  productBaseName,
  savingPhrase,
} from '../../lib/text';

export default defineCheck({
  id: 'pdp.bundle_or_volume_discount',
  category: 'aov_levers',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov'],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 2,
  title: 'Bundle or quantity-break offer on the product page',
  whyItMatters:
    '“Buy 2, save 10%” and bundles turn a one-item order into a two-item order — the most direct lever on average order value for consumables and accessories.',
  fixGuide: {
    what: 'Offer a bundle or a volume discount on product pages (e.g. 1 pack / 2 packs −10% / 3 packs −15%) with the savings shown inline.',
    why: 'Shoppers anchored on one unit will add a second when the saving is visible at the moment of choice. Quantity breaks work for consumables; bundles work for complementary items.',
    steps: [
      'Pick products that are bought repeatedly or in sets (Analytics → Sales by product; look at reorders and multi-quantity line items).',
      'Create the discount: Discounts → Create discount → “Amount off products” → “Buy X get Y” or “Volume discount” (Shopify Functions-based volume discounts are available via free apps such as Shopify Bundles for fixed bundles).',
      'Install Shopify Bundles (free) for fixed bundles, or a volume-discount app for quantity breaks, and enable its app block: Online Store → Themes → Customize → Products → Default product → Add block → the app’s “Quantity breaks” block ({{themeName}}).',
      'Place the block directly above the Buy buttons so the choice is made before tapping Add to cart.',
      'Show the per-unit price and “Most popular” tag on the middle tier.',
      'Keep discounts honest: compare-at prices must reflect real regular prices.',
    ],
    freeOption:
      'Shopify Bundles app (free) for fixed bundles and native “Buy X get Y” discounts shown via a text block.',
    appOption:
      'A bundles / volume discount app (category: bundles and quantity breaks) for a tiered selector on the product page.',
    measure:
      'Average order value, items per order and the share of orders with quantity > 1 (Shopify Analytics and the Discounts report).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const titleEl = productTitle(page);
    const title = page.capture.product?.title ?? titleEl?.text ?? '';
    const base = productBaseName(title);
    const ownPack = packSize(title);
    const atc = primaryAddToCart(page);

    // 1. Pack sizes of this product, each with its own price or saving (quantity tiers).
    const tiers = packTiers(page, base, titleEl);
    const sizes = new Set(tiers.map((t) => t.count));
    if (atc) sizes.add(ownPack?.count ?? 1);
    if (tiers.length > 0 && sizes.size >= 2) {
      const unit = plural(tiers.find((t) => t.unit)?.unit ?? ownPack?.unit ?? 'pack');
      const counts = [...sizes].sort((a, b) => a - b);
      const savings = savingsWording(tiers.flatMap((t) => (t.saving ? [t.saving] : [])));
      const shown = [...tiers].sort((a, b) => b.count - a.count).slice(0, 3);
      return result.pass(
        shown.map((t) =>
          page.evidenceFor(
            t.title,
            `Pack size “${clip(t.title.text, 80)}”: ${[t.price, t.saving]
              .filter((x): x is string => x !== undefined)
              .map((x) => `“${clip(x, 80)}”`)
              .join(', ')}.`,
            { crop: t.crop },
          ),
        ),
        {
          summary: savings
            ? `Pack sizes of this product are sold ${savings}.`
            : `Pack sizes of this product are sold at their own prices (${listCounts(counts)} ${unit}).`,
        },
      );
    }

    // 2. Pack sizes as the product's own options (e.g. Size: 1 bottle / 3 bottles / 6 bottles).
    const optionPacks = (page.capture.product?.options ?? [])
      .map((o) => o.values.map((v) => packSize(v)).filter((v) => v !== undefined))
      .find((packs) => new Set(packs.map((v) => v.count)).size >= 2);
    if (optionPacks && atc) {
      const counts = [...new Set(optionPacks.map((v) => v.count))].sort((a, b) => a - b);
      const controls = findVariantControls(page);
      const control = controls.selects[0] ?? controls.swatches[0] ?? controls.radios[0] ?? atc;
      return result.pass(
        [
          page.evidenceFor(
            control,
            `The product is sold in ${listCounts(counts)}-${singular(optionPacks[0]?.unit ?? 'pack')} options.`,
          ),
        ],
        {
          summary: `Pack sizes of this product are sold as options (${listCounts(counts)} ${plural(optionPacks[0]?.unit ?? 'pack')}).`,
        },
      );
    }

    // 3. The product itself is a multipack with its own purchase button.
    if (ownPack && ownPack.count >= 2 && atc) {
      const name = /^packs?$/.test(ownPack.unit)
        ? `${ownPack.count}-pack`
        : `${ownPack.count}-${singular(ownPack.unit)} pack`;
      return result.pass(
        [
          ...(titleEl
            ? [
                page.evidenceFor(
                  titleEl,
                  `“${clip(titleEl.text, 80)}” is sold as one product. No saving is shown, so no discount is reported.`,
                ),
              ]
            : []),
          page.evidenceFor(atc, `Its purchase button (“${clip(atc.text, 60)}”).`),
        ],
        { summary: `This product is a ${name} with its own purchase button.` },
      );
    }

    // 4. Bundle or quantity-break wording that shows an offer: a saving, a price or a tier.
    const isOffer = (e: ElementSnapshot) =>
      e.visible &&
      e.text.length > 0 &&
      BUNDLE_RE.test(e.text) &&
      !page.inChrome(e) &&
      !inRecommendation(page, e) &&
      showsOffer(page, e);
    const bySelector = page
      .select(
        '.bundle, .bundles, .quantity-breaks, .volume-discount, .qty-breaks, [class*="bundle"], [class*="volume-discount"], [class*="quantity-break"], [data-bundle], .pickystory, .fastbundle, .kaching-bundles, .pumper',
      )
      .find(isOffer);
    // The innermost element that carries the wording, so a wrapper never borrows it from a
    // recommendation or the footer inside it.
    const byText = page.elements.find(
      (e) =>
        e.text.length >= 6 &&
        e.text.length <= 160 &&
        isOffer(e) &&
        !page.descendantsOf(e).some((d) => d.visible && BUNDLE_RE.test(d.text)),
    );
    const hit = bySelector ?? byText;

    if (hit) {
      return result.pass(
        [page.evidenceFor(hit, `Bundle / volume offer found: “${clip(hit.text, 100)}”.`)],
        { summary: `Offer: “${clip(hit.text, 60)}”.` },
      );
    }
    const apps = ctx.appsIn('bundles_volume_discounts');
    if (apps.length > 0) {
      return result.warning(
        [
          page.evidenceMissing(
            `A bundles app (${apps.map((a) => a.name).join(', ')}) is installed but no bundle or quantity-break offer was visible on this product page.`,
          ),
        ],
        {
          summary: 'Bundles app installed; no offer visible on this product.',
          confidence: 0.7,
        },
      );
    }
    return result.fail(
      [page.evidenceMissing('No bundle or quantity discount offer was found on the product page.')],
      {
        summary: 'No bundle or volume discount.',
        confidence: 0.9,
      },
    );
  },
});

interface PackTier {
  title: ElementSnapshot;
  /** The title with its price and saving. */
  crop: Box;
  count: number;
  unit?: string;
  price?: string;
  saving?: string;
}

/** Quantity-tier wording: "Buy 2", "3 for $50", "save 10% when you buy". */
const TIER_RE = /\bbuy \d|\b\d+ for [$€£]\s?\d|\bsave \d+ ?% when/i;

const RECOMMENDATION_RE =
  /recommend|related|also-?like|upsell|cross-?sell|complementary|recently-?viewed/i;

/** Inside a "you may also like" or similar section, about other products. */
function inRecommendation(page: PageView, el: ElementSnapshot): boolean {
  return [el, ...page.ancestorsOf(el)].some(
    (a) =>
      a.classes.some((c) => RECOMMENDATION_RE.test(c)) ||
      (a.id !== undefined && RECOMMENDATION_RE.test(a.id)),
  );
}

/**
 * The wording shows an offer: its own text has a saving, a price or a quantity tier, or a
 * saving or tier sits just below it in the same column ("Bundle & save" over "Buy 2, save 10%").
 */
function showsOffer(page: PageView, el: ElementSnapshot): boolean {
  if (SAVING_RE.test(el.text) || PRICE_RE.test(el.text) || TIER_RE.test(el.text)) return true;
  const bottom = el.box.y + el.box.h;
  return page
    .textNodes({ maxChars: 120 })
    .some(
      (e) =>
        e.box.y >= el.box.y &&
        e.box.y <= bottom + 300 &&
        e.box.x < el.box.x + el.box.w &&
        e.box.x + e.box.w > el.box.x &&
        !inRecommendation(page, e) &&
        (SAVING_RE.test(e.text) || TIER_RE.test(e.text)),
    );
}

/**
 * Cards that sell this product in other pack sizes: a title naming the same product (with or
 * without a pack size) and, below it in the same column before the next such title, a price or
 * a saving. Cards are found by position because the snapshot keeps only some wrapper elements.
 * Titles of other products, the page's own title and site chrome are left out.
 */
function packTiers(
  page: PageView,
  base: string,
  ownTitle: ElementSnapshot | undefined,
): PackTier[] {
  if (base.length < 3 || !/\p{L}/u.test(base)) return [];
  const isOwnTitle = (e: ElementSnapshot) =>
    ownTitle !== undefined &&
    (e.idx === ownTitle.idx || page.ancestorsOf(e).some((a) => a.idx === ownTitle.idx));
  const matches = page
    .textNodes({ maxChars: 120 })
    .filter((e) => !isOwnTitle(e) && productBaseName(e.text) === base);
  // One title per card: drop wrappers whose own descendant is also a title.
  const titles = matches
    .filter(
      (e) =>
        !matches.some((o) => o.idx !== e.idx && page.ancestorsOf(o).some((a) => a.idx === e.idx)),
    )
    .sort(byPosition);
  const sameColumn = (a: ElementSnapshot, b: ElementSnapshot) =>
    a.box.x < b.box.x + b.box.w && a.box.x + a.box.w > b.box.x;
  const content = page.textNodes({ maxChars: 120 });
  const shortest = (a: ElementSnapshot, b: ElementSnapshot) => a.text.length - b.text.length;

  const tiers: PackTier[] = [];
  for (const title of titles) {
    const next = titles.find(
      (o) => o.box.y > title.box.y + title.box.h / 2 && sameColumn(o, title),
    );
    const end = next ? next.box.y : title.box.y + 900;
    const inside = content.filter(
      (e) => e.box.y >= title.box.y && e.box.y < end && sameColumn(e, title) && !isOwnTitle(e),
    );
    const saving = inside
      .filter((e) => e.text.length <= 80 && SAVING_RE.test(e.text))
      .sort(shortest)[0];
    const price = inside
      .filter((e) => e.text.length <= 40 && PRICE_RE.test(e.text))
      .sort(shortest)[0];
    if (!saving && !price) continue;
    const size = packSize(title.text);
    const boxes = [title, saving, price].flatMap((e) => (e ? [e.box] : []));
    tiers.push({
      title,
      crop: padBox(
        unionBox(boxes) ?? title.box,
        24,
        page.dom.documentWidth,
        page.dom.documentHeight,
      ),
      count: size?.count ?? 1,
      unit: size?.unit,
      price: price?.text,
      saving: saving?.text,
    });
  }
  return tiers;
}

/**
 * How the summary names the savings, each with its whole amount: the largest when they can be
 * compared (all percentages, or all amounts in one currency), "with a visible saving, up to
 * “Save 47%”"; otherwise each one, "with visible savings: “Save 10%” and “Save $20”".
 */
function savingsWording(texts: string[]): string | undefined {
  const phrases = [
    ...new Set(
      texts.flatMap((t) => {
        const phrase = savingPhrase(t);
        return phrase ? [phrase] : [];
      }),
    ),
  ];
  if (phrases.length === 0) return undefined;
  const figures = phrases.map((phrase) => {
    const percent = /(\d+(?:\.\d+)?)\s?%/.exec(phrase);
    if (percent) return { phrase, unit: '%', value: Number(percent[1]) };
    const amount = /([$€£])\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)/.exec(phrase);
    return {
      phrase,
      unit: amount?.[1] ?? '',
      value: Number((amount?.[2] ?? '').replace(/,/g, '')),
    };
  });
  const [first] = figures;
  const comparable =
    first !== undefined &&
    first.unit !== '' &&
    figures.every((f) => f.unit === first.unit && Number.isFinite(f.value));
  if (comparable) {
    const best = [...figures].sort((a, b) => b.value - a.value)[0] ?? first;
    return `with a visible saving, up to “${best.phrase}”`;
  }
  const quoted = phrases.slice(0, 3).map((p) => `“${p}”`);
  const list =
    quoted.length > 1
      ? `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`
      : quoted[0];
  return `with visible savings: ${list}`;
}

function singular(unit: string): string {
  if (/boxes$/i.test(unit)) return unit.slice(0, -2);
  if (/pouches$/i.test(unit)) return unit.slice(0, -2);
  return unit.replace(/s$/i, '');
}

function plural(unit: string): string {
  const one = singular(unit);
  return /(box|pouch)$/i.test(one) ? `${one}es` : `${one}s`;
}

/** "1, 3 and 6". */
function listCounts(counts: number[]): string {
  if (counts.length <= 1) return counts.join('');
  return `${counts.slice(0, -1).join(', ')} and ${counts[counts.length - 1]}`;
}
