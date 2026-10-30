import { defineCheck, result } from '../../define-check.js';
import { primaryAddToCart } from '../../lib/shopify.js';
import { DELIVERY_ESTIMATE_RE } from '../../lib/text.js';
import { verticalGap } from '../../lib/geometry.js';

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
  version: 1,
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
    const candidates = page.elements.filter(
      (e) =>
        e.visible &&
        e.text.length >= 8 &&
        e.text.length <= 240 &&
        DELIVERY_ESTIMATE_RE.test(e.text),
    );
    const nearAtc = atc ? candidates.filter((e) => verticalGap(atc.box, e.box) <= 600) : candidates;
    const byApp = page
      .byClassOrId(
        /delivery-?(estimate|date|time)|estimated-?delivery|shipping-?estimate|eta|get-it-by|order-?deadline/i,
      )
      .find((e) => e.visible && e.text.length > 0);

    const hit = nearAtc[0] ?? byApp ?? candidates[0];
    if (hit) {
      const near = atc ? verticalGap(atc.box, hit.box) <= 600 : true;
      const ev = [page.evidenceFor(hit, `Delivery estimate found: “${hit.text}”.`)];
      if (near)
        return result.pass(ev, { summary: `Delivery estimate: “${hit.text.slice(0, 80)}”.` });
      return result.warning(ev, {
        summary: 'A delivery estimate exists but is far from the add-to-cart button.',
      });
    }

    const evidence = atc
      ? [
          page.evidenceFor(
            atc,
            'No estimated delivery date or time appears near the add-to-cart button.',
          ),
        ]
      : [page.evidenceMissing('No estimated delivery date or time appears on the product page.')];
    return result.fail(evidence, {
      summary: 'No delivery estimate on the product page.',
      confidence: 0.85,
    });
  },
});
