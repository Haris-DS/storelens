import { defineCheck, result } from '../../define-check.js';

/** Noise we never count (extension/privacy-blocker artefacts, favicon 404s, CORS fonts). */
const IGNORE_RE =
  /favicon|ERR_BLOCKED_BY_CLIENT|net::ERR_ABORTED|ResizeObserver loop|Failed to load resource.*(\.woff|\.ttf|font)|third-party cookie|SameSite|google_tag|gtm\.js|doubleclick|facebook\.net|Permissions policy/i;

const FIRST_PARTY_MAX = 0;
const THIRD_PARTY_WARN = 3;

export default defineCheck({
  id: 'global.broken_console',
  category: 'trust',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 3,
  version: 1,
  title: 'Key pages load without JavaScript errors',
  whyItMatters:
    'JavaScript errors silently break add-to-cart buttons, variant pickers and cart drawers — the shopper just sees a button that does nothing.',
  fixGuide: {
    what: 'Fix JavaScript errors on the homepage, product page and cart so theme and app features work reliably.',
    why: 'An error in one app script can stop every script that runs after it, including the theme’s own add-to-cart logic. These failures are invisible in Shopify admin.',
    steps: [
      'Open your product page in Chrome, press F12 (or right-click → Inspect) and open the Console tab. Reload the page and note each red error and the file it comes from.',
      'If the file comes from an app (the URL usually contains the app’s name), open Apps in Shopify admin and check that app’s settings, update it, or contact its support with the error text. Uninstall apps you no longer use.',
      'If the file is part of the theme ({{themeName}}), check Online Store → Themes → … → Edit code is not needed first: look for a theme update (Themes → Theme library → Update available) and test it on a duplicate.',
      'Leftover code from uninstalled apps: in Customize → Theme settings → App embeds, switch off embeds for apps you removed.',
      'After each fix, reload with the Console open until no red errors remain, then test adding a product to cart on a phone.',
    ],
    freeOption:
      'Chrome DevTools Console (free) to find the errors; uninstalling or updating the responsible app.',
    appOption:
      'Not an app problem to solve with another app. If errors come from the theme, a Shopify Expert (theme developer) can fix them in an hour or two.',
    measure:
      'Zero console errors on homepage, product and cart pages; add-to-cart rate in Shopify Analytics should recover if errors were blocking it.',
  },
  evaluate(ctx) {
    const views = ctx.pages.filter(
      (p) => p.device === 'mobile' && ['home', 'product', 'cart'].includes(p.pageType),
    );
    if (views.length === 0) return result.notDetectable('No mobile page captures were available.');

    const evidence = [];
    let firstParty = 0;
    let thirdParty = 0;
    for (const view of views) {
      const errors = view.capture.consoleErrors.filter(
        (e) => !IGNORE_RE.test(`${e.message} ${e.source ?? ''}`),
      );
      const fp = errors.filter((e) => !e.thirdParty);
      const tp = errors.filter((e) => e.thirdParty);
      firstParty += fp.length;
      thirdParty += tp.length;
      for (const err of [...fp, ...tp].slice(0, 3)) {
        evidence.push(
          view.evidenceText(
            `${err.message}${err.source ? ` (${err.source})` : ''}`,
            `${err.thirdParty ? 'Third-party' : 'Store'} JavaScript error on the ${view.pageType} page.`,
          ),
        );
      }
    }

    if (firstParty === 0 && thirdParty === 0) {
      const first = views[0];
      if (!first) return result.notDetectable('No pages available.');
      return result.pass(
        [
          first.evidenceMetric(
            { name: 'Console errors', value: 0, threshold: 1, comparator: '<' },
            'No JavaScript errors were logged on the homepage, product page or cart.',
          ),
        ],
        { summary: 'No JavaScript errors detected.' },
      );
    }

    const summary = `${firstParty} store error${firstParty === 1 ? '' : 's'} and ${thirdParty} third-party error${thirdParty === 1 ? '' : 's'} across key pages.`;
    if (firstParty > FIRST_PARTY_MAX) return result.fail(evidence, { summary });
    if (thirdParty >= THIRD_PARTY_WARN) return result.warning(evidence, { summary });
    return result.warning(evidence, { summary, confidence: 0.6, impact: 2 });
  },
});
