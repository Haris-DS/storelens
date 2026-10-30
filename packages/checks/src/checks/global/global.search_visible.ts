import { defineCheck, result } from '../../define-check.js';
import { SEARCH_RE } from '../../lib/text.js';

export default defineCheck({
  id: 'global.search_visible',
  category: 'navigation_discovery',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Search is visible in the header on mobile',
  whyItMatters:
    'Shoppers who search convert 2–3× more often than those who browse; hiding search inside a menu removes that shortcut.',
  fixGuide: {
    what: 'Show a search icon or search field in the mobile header, visible without opening the menu.',
    why: 'Visitors who know what they want use search. If they cannot find it in one tap they leave for a store where they can.',
    steps: [
      'Open Online Store → Themes → Customize and switch the preview to mobile (phone icon at the top).',
      'Select the Header section. In {{themeName}}, enable the search icon setting (often named “Show search icon” or part of the header layout options).',
      'If your theme hides search inside the hamburger menu on mobile, choose a header layout that keeps the search icon beside the cart icon.',
      'Open Online Store → Navigation and make sure the search page (/search) is not blocked or redirected.',
      'Save, then on a phone confirm the icon is at least 44×44 px and opens the search field in one tap.',
    ],
    freeOption:
      'Header section settings in the theme editor; every current Shopify theme can show a search icon.',
    appOption:
      'A search & filters app (category: search and discovery) adds predictive results, typo tolerance and product filters; Shopify’s own Search & Discovery app is free.',
    measure:
      'Shopify Analytics → “Top online store searches” report: searches per session should rise, and conversion rate of sessions with a search is a good health metric.',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile');
    if (!page) return result.notDetectable('The mobile homepage could not be captured.');

    const header = page.header();
    const headerBottom = header ? header.box.y + header.box.h : 160;

    const searchControls = page.elements.filter(
      (e) =>
        e.visible &&
        e.box.y < headerBottom + 8 &&
        ((e.tag === 'input' && (e.type === 'search' || e.name === 'q')) ||
          ((e.interactive || e.role === 'search' || e.tag === 'form') &&
            ((e.ariaLabel !== undefined && SEARCH_RE.test(e.ariaLabel)) ||
              (e.href !== undefined && /\/search\b/.test(e.href)) ||
              (e.title !== undefined && SEARCH_RE.test(e.title)) ||
              e.classes.some((c) => /search/i.test(c)) ||
              (e.id !== undefined && /search/i.test(e.id)) ||
              SEARCH_RE.test(e.text)))),
    );

    const control = searchControls.find((e) => e.box.w > 0 && e.box.h > 0);
    if (control) {
      return result.pass([
        page.evidenceFor(
          control,
          `A search ${control.tag === 'input' ? 'field' : 'control'} is visible in the mobile header.`,
        ),
      ]);
    }

    // Search exists somewhere but not in the header → warning.
    const anywhere = page.elements.find(
      (e) =>
        e.visible &&
        ((e.tag === 'input' && (e.type === 'search' || e.name === 'q')) ||
          (e.href !== undefined && /\/search\b/.test(e.href)) ||
          (e.ariaLabel !== undefined && SEARCH_RE.test(e.ariaLabel) && e.interactive)),
    );
    if (anywhere) {
      return result.warning([
        page.evidenceFor(
          anywhere,
          'Search exists on the page but is not in the mobile header where shoppers expect it.',
        ),
      ]);
    }

    return result.fail([
      page.evidenceMissing('No visible search icon or field was found in the mobile header.', {
        x: 0,
        y: 0,
        w: page.viewport.width,
        h: Math.min(page.viewport.height, headerBottom + 40),
      }),
    ]);
  },
});
