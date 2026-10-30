import { defineCheck, result } from '../../define-check.js';
import { wordCount } from '../../lib/text.js';

/**
 * Hybrid: deterministic structure signals (headings, bullets, collapsible rows, length) decide
 * the obvious cases; the LLM judges scannability and benefit-orientation for the rest.
 */
export default defineCheck({
  id: 'pdp.description_structure',
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  method: 'hybrid',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Product description is scannable and benefit-led',
  whyItMatters:
    'Shoppers skim; a wall of text hides the reasons to buy, while short benefit bullets and collapsible details get read and answer objections.',
  fixGuide: {
    what: 'Restructure the description of {{productName}}: a 1–2 sentence benefit summary, 3–5 benefit bullets, then details (materials, sizing, care, shipping) in collapsible rows.',
    why: 'People read product pages in an F-pattern: headline, first lines, bullets. Benefits (“keeps you warm to -10°C”) convert; specs alone (“300 gsm fleece”) do not — give both, in that order.',
    steps: [
      'Go to Products → {{productName}} → Description. Write one opening sentence that states the main benefit and who it is for.',
      'Add a bulleted list of 3–5 benefits, each starting with the outcome and followed by the feature that delivers it.',
      'Move specifications, materials, sizing, care and shipping details out of the description into collapsible rows: Online Store → Themes → Customize → Products → Default product → Add block → “Collapsible row” ({{themeName}}) — one row per topic.',
      'Use product metafields (Settings → Custom data → Products) for specs so each collapsible row pulls the right content per product.',
      'Keep paragraphs under 3 lines on mobile; add a subheading every 2–3 paragraphs if the copy is long.',
      'Repeat for your top 20 products by revenue.',
    ],
    freeOption: 'Shopify’s description editor and theme Collapsible row blocks.',
    appOption:
      'A product page builder (category: page builder) for rich comparison tables or tabs on hero products; not needed for most catalogs.',
    measure:
      'Product page scroll depth and add-to-cart rate for updated products vs. a control group of unchanged products.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const desc = page
      .selectVisible(
        '.product__description, .product-description, .product-single__description, .rte, [itemprop="description"], .product__text, .description, #ProductDescription, .product-detail__description',
      )
      .find((e) => e.text.length > 0);
    const product = ctx.product;
    const vars = product ? { productName: product.title } : undefined;
    // Element snapshots truncate text; read the full text through cheerio for word counts.
    const text = desc ? page.$(desc.selector).text() : (product?.descriptionText ?? '');
    const words = wordCount(text);

    const collapsibles = page
      .select(
        'details, .accordion, .collapsible-content, .product__accordion, .collapsible, [data-accordion], .tabs, .product-tabs',
      )
      .filter((e) => e.visible || e.box.h > 0);
    const descHtml = desc ? (page.$(desc.selector).html() ?? '') : '';
    const bulletCount = (descHtml.match(/<li\b/gi) ?? []).length;
    const headingCount = (descHtml.match(/<h[2-6]\b|<strong\b|<b\b/gi) ?? []).length;

    if (!desc && words === 0) {
      return result.fail(
        [page.evidenceMissing('No product description was found on the product page.')],
        { summary: 'No description.', vars },
      );
    }

    const evidence = desc
      ? [
          page.evidenceFor(
            desc,
            `Description: ${words} words, ${bulletCount} bullet point${bulletCount === 1 ? '' : 's'}, ${headingCount} subheading/bold ${headingCount === 1 ? 'label' : 'labels'}, ${collapsibles.length} collapsible section${collapsibles.length === 1 ? '' : 's'} on the page.`,
          ),
        ]
      : [page.evidenceText(text.slice(0, 200), `Description (from product data): ${words} words.`)];

    // Clear deterministic verdicts.
    if (words < 15 && collapsibles.length === 0) {
      return result.fail(evidence, {
        summary: `The description is only ${words} words with no supporting detail sections.`,
        vars,
      });
    }
    if (words >= 120 && bulletCount === 0 && headingCount === 0 && collapsibles.length === 0) {
      return result.fail(evidence, {
        summary: `A ${words}-word description with no bullets, subheadings or collapsible sections (wall of text).`,
        vars,
      });
    }
    if (bulletCount >= 3 && (collapsibles.length > 0 || words <= 250)) {
      return result.pass(evidence, {
        summary: `${bulletCount} benefit bullets${collapsibles.length ? ` and ${collapsibles.length} collapsible sections` : ''}.`,
        vars,
        confidence: 0.9,
      });
    }
    // Ambiguous → defer to the LLM.
    return null;
  },
  llm: {
    promptName: 'pdp.description_structure',
    promptVersion: 1,
    buildInput(ctx) {
      const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
      if (!page) return null;
      const desc = page
        .selectVisible(
          '.product__description, .product-description, .product-single__description, .rte, [itemprop="description"], .description',
        )
        .find((e) => e.text.length > 0);
      const text = (desc?.text ?? ctx.product?.descriptionText ?? '').slice(0, 2500);
      const html = desc
        ? (page.$(desc.selector).html() ?? '').replace(/\s+/g, ' ').slice(0, 3000)
        : '';
      return {
        images: [{ pageType: 'product', device: page.device, kind: 'fullPage' }],
        text: `Product: ${ctx.product?.title ?? page.dom.title}\n\nDescription text:\n${text || '(empty)'}\n\nDescription HTML (truncated):\n${html || '(n/a)'}`,
        instructions:
          'Judge whether the product description is scannable and benefit-led: a short benefit summary, bullet points or short paragraphs, subheadings or collapsible sections for details, and benefits stated before specifications. A long unbroken block of text, or copy that lists only specifications, is a fail. Short but well-structured copy with details in collapsible rows is a pass. Return warning when structure is partial.',
      };
    },
    interpret(output, ctx) {
      const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
      if (!page) return result.notDetectable('The product page could not be captured.');
      if (output.status === 'not_detectable') return result.notDetectable(output.evidence.note);
      const vars = ctx.product ? { productName: ctx.product.title } : undefined;
      const desc = page.selectVisible(
        '.product__description, .product-description, .rte, [itemprop="description"], .description',
      )[0];
      const evidence = [
        desc
          ? page.evidenceFor(desc, output.evidence.note)
          : page.evidenceMissing(output.evidence.note),
      ];
      if (output.evidence.quote)
        evidence.push(
          page.evidenceText(output.evidence.quote, `Quoted from the ${output.evidence.region}.`),
        );
      const extra = {
        confidence: output.confidence,
        summary: output.reasoning.slice(0, 300),
        vars,
      };
      if (output.status === 'pass') return result.pass(evidence, extra);
      if (output.status === 'warning') return result.warning(evidence, extra);
      return result.fail(evidence, extra);
    },
  },
});
