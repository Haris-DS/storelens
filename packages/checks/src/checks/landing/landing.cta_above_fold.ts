import { defineCheck, result } from '../../define-check';
import { byPosition } from '../../lib/geometry';

const SHOP_HREF_RE = /\/(products|collections|cart)(\/|$|\?)/i;
const SHOP_TEXT_RE =
  /\b(shop|buy|order|add to (cart|bag)|get (yours|it|started)|try|discover|explore|browse|see (the )?(collection|range|products))\b/i;

export default defineCheck({
  id: 'landing.cta_above_fold',
  category: 'navigation_discovery',
  pageType: 'landing',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 1,
  title: 'Your page shows a shopping button in the first screen on mobile',
  whyItMatters:
    'Visitors who land on a content or campaign page need an obvious next step. Without a button to shop in the first screen, most read and leave.',
  fixGuide: {
    what: 'Add a clear button (e.g. “Shop the collection”) near the top of the page that links to the products the page is about.',
    why: 'Content and campaign pages attract visitors from ads, social and search. A visible next step turns that attention into product views instead of exits.',
    steps: [
      'Open the page in Online Store → Themes → Customize and select this page’s template ({{themeName}}).',
      'Add a “Rich text” or “Image banner” section at the top with a button.',
      'Link the button to the most relevant collection or product, not the homepage.',
      'Use action words that match the page (“Shop frequency healing tools”).',
      'Check on a phone that the button is visible without scrolling.',
    ],
    freeOption: 'Theme sections with buttons are built into every Online Store 2.0 theme.',
    appOption: 'A page builder app can add sticky or inline shop buttons to content pages.',
    measure:
      'Click-through rate from this page to product pages (Shopify Analytics → Reports → Landing pages).',
  },
  evaluate(ctx) {
    const page = ctx.page('landing', 'mobile');
    if (!page) return result.notDetectable('Your page could not be captured on mobile.');
    const header = page.header();
    const headerBottom = header ? header.box.y + header.box.h : 0;
    const ctas = page.elements
      .filter(
        (e) =>
          e.visible &&
          e.aboveFold &&
          e.interactive &&
          !e.fixedAncestor &&
          e.box.y >= headerBottom - 4 &&
          e.text.length >= 2 &&
          e.text.length <= 50 &&
          e.box.h >= 32 &&
          ((e.href !== undefined && SHOP_HREF_RE.test(e.href)) || SHOP_TEXT_RE.test(e.text)),
      )
      .sort(byPosition);
    const cta = ctas[0];
    if (cta) {
      return result.pass(
        [page.evidenceFor(cta, `“${cta.text}” is visible in the first screen on mobile.`)],
        { summary: `First-screen button: “${cta.text}”.` },
      );
    }
    return result.fail(
      [
        page.evidenceMissing(
          'No button or link to products is visible in the first screen of this page on mobile (header menu excluded).',
          { x: 0, y: 0, w: page.viewport.width, h: page.viewport.height },
        ),
      ],
      { summary: 'No shopping button in the first screen.' },
    );
  },
});
