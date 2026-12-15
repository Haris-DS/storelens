import { defineCheck, result } from '../../define-check';
import { primaryAddToCart } from '../../lib/shopify';
import type { ElementSnapshot, Evidence } from '@storelens/shared';
import { classifyDeliveryText, clip, type DeliveryTextKind } from '../../lib/text';
import { verticalGap } from '../../lib/geometry';

export default defineCheck({
  id: 'pdp.delivery_estimate',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 3,
  title: 'Product page shows an estimated delivery date or time',
  whyItMatters:
    '“When will I get it?” decides many purchases, especially gifts; a concrete estimate (“Arrives Tue, Nov 4”) converts better than silence or “3–5 days”.',
  fixGuide: {
    what: 'Show an estimated delivery window or date near the add-to-cart button, e.g. “Order by 2pm — arrives Thu, Nov 6”.',
    why: 'Delivery uncertainty is a hidden objection. A specific date sets expectations, cuts “where is my order” tickets and creates gentle urgency around cut-off times.',
    steps: [
      'Work out realistic numbers: handling time (days to ship) and transit time per shipping method from Settings → Shipping and delivery.',
      'Shopify can show estimated delivery dates at checkout and in some themes on the product page: Settings → Shipping and delivery → Shipping → (your profile) → Add transit time to each rate.',
      'Open Online Store → Themes → Customize → Products → Default product and add a “Text” or “Icon with text” block under Buy buttons with “Ships in 1–2 business days · Delivery 3–5 business days” as a baseline.',
      'For a dynamic date (“Get it by …”), install a delivery estimate app and enable its app block in the same section of {{themeName}}.',
      'Add the daily order cut-off time if you ship same day (“Order within 3h 12m for same-day dispatch”) only if it is true every day.',
      'Keep the same wording in the cart and checkout.',
    ],
    freeOption:
      'A static text block with handling + transit time, and transit times configured on shipping rates.',
    appOption:
      'A delivery date estimate app (category: shipping information) that computes dates from cut-off, handling and transit time by country.',
    measure: 'Add-to-cart rate and pre-purchase “when will it arrive” support messages.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const atc = primaryAddToCart(page);
    // Compact visible text, shortest first, so the statement itself is cited rather than a
    // container whose text happens to include it. Hidden policy panels are not shown to shoppers.
    const statements = page
      .textNodes({ includeChrome: true })
      .filter((e) => e.text.length >= 8)
      .map((el) => ({ el, kind: classifyDeliveryText(el.text) }))
      .filter((s): s is { el: ElementSnapshot; kind: DeliveryTextKind } => s.kind !== null);
    const near = (el: ElementSnapshot) => (atc ? verticalGap(atc.box, el.box) <= 600 : false);
    const ranked = (kind: DeliveryTextKind) =>
      statements
        .filter((s) => s.kind === kind)
        .map((s) => s.el)
        .sort(
          (a, b) =>
            Number(near(b)) - Number(near(a)) ||
            Number(page.inChrome(a)) - Number(page.inChrome(b)),
        );
    const arrival = ranked('arrival')[0];
    const dispatch = ranked('dispatch')[0];
    const cadence = ranked('cadence')[0];
    const unavailable = ranked('unavailable')[0];
    const deferred = ranked('deferred')[0];
    const label = atc ? buttonName(atc) : '';
    const where = (el: ElementSnapshot) => (atc ? positionFrom(el, atc, label) : '');

    if (arrival) {
      const quote = `“${clip(arrival.text, 120)}”`;
      if (!atc) {
        return result.notDetectable(
          `An arrival estimate is shown (${quote}), but the purchase button was not found in the capture, so its distance from the button could not be measured.`,
        );
      }
      if (near(arrival)) {
        return result.pass(
          [page.evidenceFor(arrival, `Arrival estimate ${quote} sits ${where(arrival)}.`)],
          { summary: `Delivery estimate: “${clip(arrival.text, 80)}”.` },
        );
      }
      return result.warning(
        [
          page.evidenceFor(
            arrival,
            `Arrival estimate ${quote} is ${where(arrival)}, too far for shoppers deciding at the button.`,
          ),
        ],
        { summary: 'A delivery estimate exists but is far from the add-to-cart button.' },
      );
    }

    // Wording that looks like an estimate but is not one, shown so the merchant sees why.
    const lookalikes: Evidence[] = [
      ...(deferred
        ? [
            page.evidenceFor(
              deferred,
              `“${clip(deferred.text, 120)}” leaves the delivery date to checkout; it gives no arrival date or time.`,
            ),
          ]
        : []),
      ...(cadence
        ? [
            page.evidenceFor(
              cadence,
              `“${clip(cadence.text, 120)}” is a subscription schedule, not an arrival estimate for the first order.`,
            ),
          ]
        : []),
    ];

    if (dispatch) {
      return result.warning(
        [
          page.evidenceFor(
            dispatch,
            `“${clip(dispatch.text, 120)}” says when the order ships, not when it arrives${atc ? `; it is ${where(dispatch)}` : ''}.`,
          ),
          ...lookalikes,
        ],
        {
          summary: `Only dispatch timing is shown (“${clip(dispatch.text, 60)}”), not when the order arrives.`,
          confidence: 0.8,
        },
      );
    }

    // A delivery-date widget with nothing to show: the capture cannot tell whether shoppers
    // (who may enter a postcode or be elsewhere) see a date.
    if (unavailable) {
      return result.notDetectable(
        `The page showed “${clip(unavailable.text, 80)}” when it was captured, with no arrival date or time. Whether shoppers see an estimate could not be determined from this capture.`,
      );
    }

    const evidence = atc
      ? [
          page.evidenceFor(
            atc,
            `No arrival estimate (such as “Arrives in 3–5 business days”) appears near the ${label} button.`,
          ),
          ...lookalikes,
        ]
      : [
          page.evidenceMissing('No estimated delivery date or time appears on the product page.'),
          ...lookalikes,
        ];
    return result.fail(evidence, {
      summary: 'No delivery estimate on the product page.',
      confidence: 0.85,
    });
  },
});

/** The button's own words in quotes, e.g. “Add to cart”, for notes. */
function buttonName(atc: ElementSnapshot): string {
  const words = (atc.text || atc.ariaLabel || atc.value || '').replace(/\s+/g, ' ').trim();
  return words ? `“${words.slice(0, 60)}”` : 'purchase';
}

/** Where a statement sits relative to the purchase button, in page pixels. */
function positionFrom(el: ElementSnapshot, atc: ElementSnapshot, label: string): string {
  const below = el.box.y - (atc.box.y + atc.box.h);
  if (below >= 0) return `${below}px below the ${label} button`;
  const above = atc.box.y - (el.box.y + el.box.h);
  if (above >= 0) return `${above}px above the ${label} button`;
  return `level with the ${label} button`;
}
