import { defineCheck, result } from '../../define-check.js';
import { findVariantControls } from '../../lib/shopify.js';
import { SOLD_OUT_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'pdp.variant_ux',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Variants use swatches/buttons and show sold-out options clearly',
  whyItMatters:
    'Dropdowns hide the choices and sold-out surprises after selection frustrate shoppers; visible option buttons with greyed-out sold-out values keep people moving.',
  fixGuide: {
    what: 'Show product options as pills/buttons (and color swatches for colors) instead of dropdowns, and mark unavailable combinations as sold out before the shopper selects them.',
    why: 'Visible options let shoppers see at a glance what exists (and what colors look like); dropdowns require taps and hide the range. Clear sold-out states prevent the dead end of picking a size and then being told it is unavailable.',
    steps: [
      'Open Online Store → Themes → Customize → Products → Default product → Product information → Variant picker block.',
      'Set the picker type to “Pills”/“Buttons” (not “Dropdown”) in {{themeName}}. For a Color option, enable “Swatches” and configure swatch colors or images (Dawn 13+ supports swatches via Settings → Custom data → Category metafields / product option swatches).',
      'Enable “Show unavailable variants as sold out / disabled” in the same block so sold-out combinations appear greyed-out with a strike-through.',
      'If a variant is permanently gone, delete it under Products → the product → Variants rather than leaving it sold out.',
      'Enable “Notify me when back in stock” via a back-in-stock app or Shopify Inbox for popular sold-out sizes.',
      'Test on a phone: options must be tappable (≥ 44px) and the selected option clearly highlighted.',
    ],
    freeOption: 'Variant picker block settings in the theme editor.',
    appOption:
      'A variant swatch app (category: product options) for image swatches on older themes; a back-in-stock app (category: back in stock) for sold-out variants.',
    measure:
      'Add-to-cart rate on multi-variant products and the number of “variant unavailable” dead-ends (heatmap/session recording tool).',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');
    const product = ctx.product;
    const vars = product ? { productName: product.title } : undefined;

    const { selects, radios, swatches } = findVariantControls(page);
    const optionCount =
      product?.options.filter((o) => !(o.name === 'Title' && o.values.length === 1)).length ?? null;

    if (
      optionCount === 0 ||
      (optionCount === null && selects.length === 0 && radios.length === 0 && swatches.length === 0)
    ) {
      if (optionCount === 0) {
        return result.pass(
          [
            page.evidenceText(
              'Single variant',
              'This product has a single variant, so no variant picker is needed.',
            ),
          ],
          {
            summary: 'Single-variant product.',
            vars,
          },
        );
      }
      return result.notDetectable('No variant picker was found on the product page.');
    }

    const evidence = [];
    const usesButtons = radios.length > 0 || swatches.length > 0;
    const hasSelectWithManyOptions = selects.some((s) => (s.selectOptions?.length ?? 0) > 1);

    if (usesButtons) {
      const sample = radios[0] ?? swatches[0];
      if (sample) {
        const label = page.select(`label[for="${sample.id ?? ''}"]`)[0];
        evidence.push(
          page.evidenceFor(
            label ?? sample,
            `Options are shown as ${swatches.length > 0 ? 'swatches/buttons' : 'buttons'} (${radios.length || swatches.length} options visible).`,
          ),
        );
      }
    }
    if (hasSelectWithManyOptions) {
      const sel = selects[0];
      if (sel)
        evidence.push(
          page.evidenceFor(
            sel,
            `Options use a dropdown (${sel.selectOptions?.length ?? 0} choices hidden until opened).`,
          ),
        );
    }

    // Sold-out handling: any disabled/sold-out option markers?
    const soldOutMarkers =
      radios.filter(
        (r) => r.disabled || r.classes.some((c) => /disabled|sold-?out|unavailable/i.test(c)),
      ).length +
      swatches.filter(
        (s) =>
          s.disabled || s.classes.some((c) => /disabled|sold-?out|unavailable|crossed/i.test(c)),
      ).length +
      selects.reduce(
        (n, s) =>
          n + (s.selectOptions?.filter((o) => o.disabled || SOLD_OUT_RE.test(o.text)).length ?? 0),
        0,
      ) +
      page.select(
        'label.disabled, label.sold-out, label[class*="sold-out"], label[class*="unavailable"], .variant-input--disabled, .swatch--sold-out',
      ).length;
    const unavailableKnown = product ? product.unavailableVariantCount : null;

    if (soldOutMarkers > 0) {
      evidence.push(
        page.evidenceText(
          `${soldOutMarkers} marked`,
          `${soldOutMarkers} option${soldOutMarkers === 1 ? '' : 's'} are visibly marked as sold out/unavailable before selection.`,
        ),
      );
    } else if (unavailableKnown !== null && unavailableKnown > 0) {
      evidence.push(
        page.evidenceText(
          `${unavailableKnown} unavailable`,
          `${unavailableKnown} variant${unavailableKnown === 1 ? ' is' : 's are'} unavailable but no option is marked as sold out in the picker.`,
        ),
      );
    }

    const soldOutProblem =
      unavailableKnown !== null && unavailableKnown > 0 && soldOutMarkers === 0;

    if (usesButtons && !hasSelectWithManyOptions && !soldOutProblem) {
      return result.pass(evidence, {
        summary: 'Options shown as buttons/swatches with clear sold-out states.',
        vars,
      });
    }
    if (!usesButtons && hasSelectWithManyOptions && soldOutProblem) {
      return result.fail(evidence, {
        summary: 'Dropdown variant picker and sold-out variants are not marked.',
        vars,
      });
    }
    if (!usesButtons && hasSelectWithManyOptions) {
      return result.warning(evidence, { summary: 'Options are hidden in a dropdown.', vars });
    }
    if (soldOutProblem) {
      return result.warning(evidence, {
        summary: 'Sold-out variants are not marked in the picker.',
        vars,
      });
    }
    return result.pass(
      evidence.length ? evidence : [page.evidenceText('variant picker', 'Variant picker present.')],
      { summary: 'Variant picker is usable.', vars, confidence: 0.8 },
    );
  },
});
