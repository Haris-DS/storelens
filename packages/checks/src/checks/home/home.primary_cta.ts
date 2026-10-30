import { defineCheck, result } from '../../define-check.js';
import { byPosition } from '../../lib/geometry.js';

const CTA_TEXT_RE =
  /\b(shop|buy|get|start|explore|discover|browse|view|see|order|find|try|build|claim|grab)\b/i;
const WEAK_CTA_RE = /^\s*(learn more|read more|more|click here|here)\s*$/i;

export default defineCheck({
  id: 'home.primary_cta',
  category: 'navigation_discovery',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'A clear call-to-action button is visible above the fold on mobile',
  whyItMatters:
    'Without an obvious next step on the first screen, mobile visitors scroll aimlessly or leave; one strong button routes them to products.',
  fixGuide: {
    what: 'Show one prominent, specific call-to-action button (e.g. “Shop best sellers”) in the first screen of the mobile homepage.',
    why: 'The homepage’s job is to move people to a collection or product. A visible button with a concrete verb does that far better than a headline alone or a “Learn more” link.',
    steps: [
      'Open Online Store → Themes → Customize, switch to mobile preview, and select the first banner section.',
      'Enable the button (in {{themeName}} the banner section has “Button label” and “Button link” fields). Use a specific label such as “Shop hoodies” or “Shop best sellers”.',
      'Link it to your highest-converting collection (Analytics → Sales by product → group into a collection if needed).',
      'Set the button style to the primary/solid style so it contrasts with the image; avoid outline buttons on photos.',
      'Reduce the banner height on mobile (section setting “Banner height” → Small/Medium) so the button is visible without scrolling.',
      'If there are two buttons, keep one primary and make the second one secondary or remove it.',
    ],
    freeOption: 'Banner section settings in the theme editor.',
    appOption: 'Not needed.',
    measure:
      'Click-through rate from the homepage to collections and product pages (Shopify Analytics → Sessions by landing page, or a free heatmap tool).',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile');
    if (!page) return result.notDetectable('The mobile homepage could not be captured.');

    const header = page.header();
    const headerBottom = header ? header.box.y + header.box.h : 0;

    const buttons = page.elements
      .filter(
        (e) =>
          e.visible &&
          e.aboveFold &&
          e.interactive &&
          !e.fixedAncestor &&
          e.box.y >= headerBottom - 4 &&
          e.text.length >= 3 &&
          e.text.length <= 40 &&
          (e.tag === 'button' || e.tag === 'a' || e.role === 'button') &&
          (e.classes.some((c) => /\b(btn|button|cta)\b|button--|btn-/i.test(c)) ||
            e.role === 'button' ||
            e.tag === 'button' ||
            CTA_TEXT_RE.test(e.text)) &&
          e.box.h >= 36 &&
          e.box.w >= 100,
      )
      .sort(byPosition);

    if (buttons.length === 0) {
      return result.fail([
        page.evidenceMissing(
          'No call-to-action button is visible in the first screen of the mobile homepage.',
          {
            x: 0,
            y: 0,
            w: page.viewport.width,
            h: page.viewport.height,
          },
        ),
      ]);
    }

    const strong = buttons.find((b) => CTA_TEXT_RE.test(b.text) && !WEAK_CTA_RE.test(b.text));
    if (strong) {
      return result.pass(
        [page.evidenceFor(strong, `“${strong.text}” button is visible above the fold on mobile.`)],
        {
          summary: `Primary CTA: “${strong.text}”.`,
        },
      );
    }
    const weak = buttons[0];
    if (!weak) return result.notDetectable('Could not isolate a CTA button.');
    return result.warning(
      [
        page.evidenceFor(
          weak,
          `A button is visible above the fold but its label (“${weak.text}”) is not a specific shopping action.`,
        ),
      ],
      { summary: `Above-the-fold button says “${weak.text}”.` },
    );
  },
});
