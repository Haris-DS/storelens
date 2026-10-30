import { defineCheck, result } from '../../define-check.js';
import { FREE_SHIPPING_RE, FREE_SHIPPING_THRESHOLD_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'aov.free_shipping_threshold',
  category: 'aov_levers',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['aov', 'quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'A free-shipping threshold exists and is communicated',
  whyItMatters:
    'A free-shipping threshold slightly above your typical order value is the most reliable way to lift average order value, and it only works if shoppers know about it.',
  fixGuide: {
    what: 'Offer free shipping above a minimum order value (set ~15–30% above your current average order value) and state it in the announcement bar, on product pages and in the cart.',
    why: 'Shoppers will add a second item to avoid paying for shipping — but only when the threshold is visible before they reach checkout. Communicated thresholds raise AOV; hidden ones do nothing.',
    steps: [
      'Find your average order value: Analytics → Reports → “Average order value over time” (last 90 days). Set the threshold 15–30% above it, rounded to a clean number ({{freeShippingThreshold|e.g. $75}}).',
      'Settings → Shipping and delivery → your shipping profile → each zone → Add rate → “Free shipping”, condition “Based on order price”, minimum = your threshold. Keep a paid rate below the threshold.',
      'Open Online Store → Themes → Customize → Announcement bar ({{themeName}}) and write “Free shipping on orders over {{freeShippingThreshold|$75}}”.',
      'Add the same line under the add-to-cart button on product pages (Icon with text block).',
      'Enable a free-shipping progress bar in the cart (see the cart finding).',
      'Review after 30 days: if most orders already exceed the threshold, raise it; if the share of orders just above it jumped, it is working.',
    ],
    freeOption: 'Shipping rates in Shopify settings plus theme text blocks.',
    appOption:
      'A free-shipping bar app (category: cart progress bar) to show the dynamic “X away from free shipping” message.',
    measure:
      'Average order value and distribution of order totals around the threshold (Analytics → Orders), 4 weeks before vs after.',
  },
  evaluate(ctx) {
    const pages = ctx.pages.filter((p) => p.device === 'mobile');
    const all = pages.length > 0 ? pages : [...ctx.pages];
    if (all.length === 0) return result.notDetectable('No pages were captured.');

    // Any page stating a threshold.
    for (const page of all) {
      const hit = page.elements.find(
        (e) => e.visible && e.text.length <= 240 && FREE_SHIPPING_THRESHOLD_RE.test(e.text),
      );
      if (hit) {
        const m = FREE_SHIPPING_THRESHOLD_RE.exec(hit.text);
        return result.pass(
          [
            page.evidenceFor(
              hit,
              `Free-shipping threshold communicated on the ${page.pageType} page: “${hit.text.slice(0, 120)}”.`,
            ),
          ],
          {
            summary: `Threshold communicated: “${(m?.[0] ?? hit.text).slice(0, 60)}”.`,
            vars: m ? { freeShippingThreshold: m[0] } : undefined,
          },
        );
      }
    }

    // Free shipping on everything — no threshold needed, but worth noting the AOV trade-off.
    for (const page of all) {
      const allFree = page.elements.find(
        (e) =>
          e.visible &&
          e.text.length <= 160 &&
          /free (shipping|delivery) (on (all|every) orders?|worldwide|sitewide|always|on everything)/i.test(
            e.text,
          ),
      );
      if (allFree) {
        return result.warning(
          [
            page.evidenceFor(
              allFree,
              `The store offers unconditional free shipping (“${allFree.text}”); a threshold would turn this into an AOV lever.`,
            ),
          ],
          {
            summary: 'Unconditional free shipping; consider a threshold to lift AOV.',
            impact: 3,
            confidence: 0.8,
          },
        );
      }
    }

    // Free shipping mentioned but no amount → unclear.
    for (const page of all) {
      const vague = page.elements.find(
        (e) => e.visible && e.text.length <= 160 && FREE_SHIPPING_RE.test(e.text),
      );
      if (vague) {
        return result.warning(
          [
            page.evidenceFor(
              vague,
              `Free shipping is mentioned (“${vague.text}”) but the qualifying order value is not stated.`,
            ),
          ],
          {
            summary: 'Free shipping mentioned without a clear threshold.',
          },
        );
      }
    }

    const first = all[0];
    if (!first) return result.notDetectable('No pages were captured.');
    return result.fail(
      [
        first.evidenceMissing(
          'No free-shipping offer or threshold is communicated on the homepage, product page or cart.',
        ),
      ],
      {
        summary: 'No free-shipping threshold communicated.',
        confidence: 0.85,
      },
    );
  },
});
