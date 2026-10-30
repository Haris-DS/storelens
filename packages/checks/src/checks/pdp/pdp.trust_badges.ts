import { defineCheck, result } from '../../define-check.js';
import { primaryAddToCart } from '../../lib/shopify.js';
import { GUARANTEE_RE, SECURE_PAYMENT_RE } from '../../lib/text.js';
import { verticalGap } from '../../lib/geometry.js';

const PAYMENT_ICON_RE =
  /visa|mastercard|amex|american-express|paypal|apple-?pay|google-?pay|shop-?pay|klarna|payment-icon|payment-icons|payment-methods/i;

export default defineCheck({
  id: 'pdp.trust_badges',
  category: 'trust',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Guarantee and secure-payment reassurance near the buy button',
  whyItMatters:
    'A money-back guarantee and secure-payment cues next to the button lower the perceived risk at the exact moment of commitment.',
  fixGuide: {
    what: 'Add a compact row of 2–4 reassurance items under the add-to-cart button: your guarantee (e.g. “30-day money-back”), secure checkout, and accepted payment icons.',
    why: 'Risk reversal (a guarantee) and security cues matter most for first-time buyers who do not know your brand. Placed near the button, they answer the last objection.',
    steps: [
      'Write the actual guarantee you offer (check it matches Settings → Policies → Refund policy).',
      'Open Online Store → Themes → Customize → Products → Default product → Product information → Add block → “Icon with text” ({{themeName}}) — add “Secure checkout”, “30-day money-back guarantee”, and “Free returns” rows with icons.',
      'Place the block directly below Buy buttons.',
      'Add payment icons: Theme settings → Payment icons (or footer) — enable them; some themes also offer a “Payment icons” block for the product page.',
      'Avoid generic third-party “trust seals” you have not actually earned; use only real guarantees and real payment methods.',
      'Keep the row small on mobile (one line of icons, 12–14px text).',
    ],
    freeOption: 'Theme “Icon with text” blocks and the built-in payment icons setting.',
    appOption:
      'A trust badges app (category: trust badges) if your theme lacks an icon block; keep it to one row.',
    measure:
      'Add-to-cart rate and checkout completion rate for new visitors (Shopify Analytics → Conversion by new vs returning).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');
    const atc = primaryAddToCart(page);

    const texts = page.elements.filter(
      (e) => e.visible && e.text.length >= 4 && e.text.length <= 160,
    );
    const near = (e: (typeof texts)[number]) => (atc ? verticalGap(atc.box, e.box) <= 500 : true);

    const guarantee = texts.find((e) => GUARANTEE_RE.test(e.text) && near(e));
    const secure = texts.find((e) => SECURE_PAYMENT_RE.test(e.text) && near(e));
    const paymentIcons = page.elements.find(
      (e) =>
        e.visible &&
        near(e) &&
        (e.classes.some((c) => PAYMENT_ICON_RE.test(c)) ||
          (e.alt !== undefined && PAYMENT_ICON_RE.test(e.alt)) ||
          (e.ariaLabel !== undefined && PAYMENT_ICON_RE.test(e.ariaLabel)) ||
          (e.src !== undefined && /payment|visa|mastercard|paypal/i.test(e.src))),
    );
    const badgeBlock = page
      .byClassOrId(
        /trust-?badge|trust-?icons|guarantee|reassurance|badges-?row|icon-with-text|product-?usp|usp/i,
      )
      .find((e) => e.visible && near(e) && e.text.length > 0);

    const evidence = [];
    if (guarantee)
      evidence.push(
        page.evidenceFor(guarantee, `Guarantee statement near the button: “${guarantee.text}”.`),
      );
    if (secure)
      evidence.push(
        page.evidenceFor(secure, `Secure-payment reassurance near the button: “${secure.text}”.`),
      );
    if (paymentIcons)
      evidence.push(
        page.evidenceFor(paymentIcons, 'Payment method icons are displayed near the button.'),
      );
    if (badgeBlock && !guarantee && !secure)
      evidence.push(
        page.evidenceFor(
          badgeBlock,
          `A reassurance block is present (“${badgeBlock.text.slice(0, 80)}”).`,
        ),
      );

    const signals =
      [guarantee, secure, paymentIcons].filter(Boolean).length +
      (badgeBlock && !guarantee && !secure ? 1 : 0);
    if (signals >= 2)
      return result.pass(evidence, { summary: `${signals} trust signals near the buy button.` });
    if (signals === 1)
      return result.warning(evidence, { summary: 'Only one trust signal near the buy button.' });

    const ev = atc
      ? [
          page.evidenceFor(
            atc,
            'No guarantee, secure-payment text or payment icons appear near the add-to-cart button.',
          ),
        ]
      : [page.evidenceMissing('No trust badges were found on the product page.')];
    return result.fail(ev, { summary: 'No trust badges near the buy button.' });
  },
});
