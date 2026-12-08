import { defineCheck, result } from '../../define-check';

const MIN_BODY_PX = 16;
const MIN_HARD_PX = 14;
/** A single paragraph taller than this share of the phone screen reads as a wall of text. */
const WALL_OF_TEXT_SCREEN_SHARE = 0.6;

export default defineCheck({
  id: 'landing.readability',
  category: 'mobile_ux',
  pageType: 'landing',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Your page is easy to read on a phone',
  whyItMatters:
    'Small text and long walls of text make mobile visitors skim and leave before they reach the products.',
  fixGuide: {
    what: 'Use at least 16 px body text on mobile and break long paragraphs into short ones (2–4 sentences) with subheadings.',
    why: 'Most visitors read on phones. Readable, scannable text keeps them on the page long enough to be persuaded.',
    steps: [
      'Theme settings → Typography: set the body font size to at least 16 px ({{themeName}}).',
      'Split paragraphs longer than about 4 sentences.',
      'Add a subheading every few paragraphs so readers can scan.',
      'Use bullet lists for benefits and features.',
    ],
    freeOption: 'Typography settings and page formatting are built into Shopify.',
    appOption: 'Not needed.',
    measure: 'Scroll depth and time on page for this page (GA4 or Shopify Analytics).',
  },
  evaluate(ctx) {
    const page = ctx.page('landing', 'mobile');
    if (!page) return result.notDetectable('Your page could not be captured on mobile.');
    const paragraphs = page.elements.filter(
      (e) =>
        e.visible &&
        (e.tag === 'p' || e.tag === 'li') &&
        e.text.length >= 60 &&
        e.fontSizePx !== null &&
        !page.inChrome(e),
    );
    if (paragraphs.length < 2)
      return result.notDetectable('The page has too little body text to assess readability.');

    const sizes = paragraphs.map((p) => p.fontSizePx ?? 0).sort((a, b) => a - b);
    const median = sizes[Math.floor(sizes.length / 2)] ?? 0;
    const long = paragraphs.filter(
      (p) => p.box.h > page.viewport.height * WALL_OF_TEXT_SCREEN_SHARE,
    );
    const sample = paragraphs[0];
    if (!sample) return result.notDetectable('No body text found.');

    if (median < MIN_HARD_PX) {
      return result.fail(
        [
          page.evidenceFor(
            sample,
            `Body text is about ${median} px on mobile (aim for ${MIN_BODY_PX} px).`,
          ),
        ],
        { summary: `Body text is only ${median} px on mobile.` },
      );
    }
    const issues: string[] = [];
    if (median < MIN_BODY_PX) issues.push(`body text is ${median} px (aim for ${MIN_BODY_PX} px)`);
    if (long.length > 0)
      issues.push(`${long.length} paragraph(s) fill most of the phone screen (wall of text)`);
    if (issues.length > 0) {
      const el = long[0] ?? sample;
      return result.warning([page.evidenceFor(el, `Readability: ${issues.join('; ')}.`)], {
        summary: `Readability: ${issues.join('; ')}.`,
      });
    }
    return result.pass(
      [page.evidenceFor(sample, `Body text is ${median} px with short paragraphs.`)],
      { summary: `Readable on mobile (${median} px body text, short paragraphs).` },
    );
  },
});
