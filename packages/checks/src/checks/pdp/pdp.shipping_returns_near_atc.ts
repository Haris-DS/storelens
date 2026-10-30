import { defineCheck, result } from '../../define-check.js';
import { primaryAddToCart } from '../../lib/shopify.js';
import { RETURNS_RE, SHIPPING_RE } from '../../lib/text.js';
import { verticalGap } from '../../lib/geometry.js';

const NEAR_PX = 400;

export default defineCheck({
  id: 'pdp.shipping_returns_near_atc',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'Shipping and returns information sits next to the add-to-cart button',
  whyItMatters:
    '“How much is shipping?” and “Can I return it?” are the two questions shoppers ask right before tapping Add to cart; answering them there removes the hesitation.',
  fixGuide: {
    what: 'Place a short shipping line (cost, free threshold, delivery time) and a returns line (e.g. “Free 30-day returns”) within one screen of the add-to-cart button.',
    why: 'Unknown shipping cost is the number-one reason for cart abandonment. Stating it on the product page, next to the buying decision, prevents the surprise at checkout and raises add-to-cart rate.',
    steps: [
      'Decide the exact wording: e.g. “Free shipping over {{freeShippingThreshold|$75}} · Ships in 1–2 business days” and “Free 30-day returns”.',
      'Open Online Store → Themes → Customize → Products → Default product → Product information section.',
      'Click “Add block” → “Icon with text” (in {{themeName}}) or “Text”. Add two rows: a truck icon with the shipping line and a return-arrow icon with the returns line.',
      'Drag the block directly below the Buy buttons block.',
      'Optionally add a “Collapsible row” block titled “Shipping & returns” with the full policy text, linking to your policy pages.',
      'Mirror the same message in the cart (Cart section → Text block) so it stays consistent to checkout.',
    ],
    freeOption: 'Theme “Icon with text” / “Text” blocks in the product section.',
    appOption:
      'A shipping & delivery estimate app (category: shipping information) can show dynamic delivery dates by location.',
    measure:
      'Add-to-cart rate and checkout completion rate (Shopify Analytics → Online store conversion funnel).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');
    const atc = primaryAddToCart(page);
    if (!atc) return result.notDetectable('The add-to-cart button could not be located.');

    // Site chrome (header, announcement bar, footer) does not count as "near the button" even
    // when a short page puts it geometrically close.
    const inChrome = (e: (typeof page.elements)[number]) =>
      [e, ...page.ancestorsOf(e)].some(
        (a) =>
          a.tag === 'footer' ||
          a.tag === 'header' ||
          a.role === 'contentinfo' ||
          a.role === 'banner' ||
          a.classes.some((c) => /footer|header|announcement/i.test(c)) ||
          (a.id !== undefined && /footer|header|announcement/i.test(a.id)),
      );
    const textEls = page.elements.filter(
      (e) =>
        e.visible && e.text.length >= 6 && e.text.length <= 220 && !e.interactive && !inChrome(e),
    );
    const nearby = textEls.filter((e) => verticalGap(atc.box, e.box) <= NEAR_PX);

    const shipping = nearby.find((e) => SHIPPING_RE.test(e.text));
    const returns = nearby.find((e) => RETURNS_RE.test(e.text));

    const anyShipping = shipping ?? textEls.find((e) => SHIPPING_RE.test(e.text));
    const anyReturns = returns ?? textEls.find((e) => RETURNS_RE.test(e.text));

    const evidence = [];
    if (shipping)
      evidence.push(
        page.evidenceFor(shipping, `Shipping info near the button: “${shipping.text}”.`),
      );
    if (returns)
      evidence.push(page.evidenceFor(returns, `Returns info near the button: “${returns.text}”.`));

    if (shipping && returns)
      return result.pass(evidence, {
        summary: 'Shipping and returns info shown near Add to cart.',
      });

    if (shipping || returns) {
      const missing = shipping ? 'returns' : 'shipping';
      evidence.push(
        page.evidenceFor(
          atc,
          `No ${missing} information within ${NEAR_PX}px of the add-to-cart button.`,
        ),
      );
      return result.warning(evidence, {
        summary: `Only ${shipping ? 'shipping' : 'returns'} info is near the button; ${missing} is missing.`,
      });
    }

    evidence.push(
      page.evidenceFor(
        atc,
        `No shipping or returns information within ${NEAR_PX}px of the add-to-cart button.`,
      ),
    );
    if (anyShipping || anyReturns) {
      return result.fail(evidence, {
        summary: 'Shipping/returns info exists on the page but far from the add-to-cart button.',
        confidence: 0.9,
      });
    }
    return result.fail(evidence, {
      summary: 'No shipping or returns information on the product page.',
    });
  },
});
