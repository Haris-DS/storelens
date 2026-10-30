import { CWV_THRESHOLDS } from '@storelens/shared';
import { defineCheck, result } from '../../define-check.js';

export default defineCheck({
  id: 'global.cls',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 3,
  version: 1,
  title: 'Page layout is stable while loading (CLS under 0.1)',
  whyItMatters:
    'When content jumps around as the page loads, shoppers mis-tap and lose trust — a moving add-to-cart button is a lost sale.',
  fixGuide: {
    what: 'Reduce Cumulative Layout Shift so images, banners and app widgets do not push content around while the page loads.',
    why: 'Layout shifts cause mis-taps (e.g. tapping “Add to cart” and hitting a popup instead) and make a store feel broken, especially on mobile.',
    steps: [
      'Open Online Store → Themes → Customize. In every image section, make sure an image is actually uploaded (empty image slots render placeholders of a different size).',
      'For announcement bars and promo banners, set a fixed height in the section settings if {{themeName}} offers one, so they do not appear late and push the header down.',
      'Check app embeds under Theme settings → App embeds: review widgets, sticky bars and popups that inject late. Disable the ones you do not need.',
      'If a reviews widget sits under the product title, set its “minimum height” or “placeholder” option in the review app settings so space is reserved before it loads.',
      'Avoid custom fonts that swap in late: in Theme settings → Typography, prefer system fonts or keep one font family.',
      'Re-test on https://pagespeed.web.dev and confirm CLS is below 0.1.',
    ],
    freeOption:
      'Upload correctly sized images everywhere, fix banner heights in the theme editor, and disable unused app embeds.',
    appOption:
      'Most layout shift comes from apps, not the theme. Before adding a speed app, audit your installed apps and remove the ones that inject widgets late.',
    measure:
      'CLS in PageSpeed Insights (mobile) below 0.1. Also watch “Added to cart” rate on mobile in Shopify Analytics.',
  },
  evaluate(ctx) {
    const psi = ctx.psi?.home.mobile ?? ctx.psi?.product.mobile ?? null;
    if (!psi)
      return result.notDetectable('PageSpeed Insights data was not available for this store.');
    const field = psi.field?.cls ?? null;
    const lab = psi.lab.cls;
    const value = field ?? lab;
    if (value === null) return result.notDetectable('PageSpeed Insights returned no CLS value.');

    const source = field !== null ? 'real-user (CrUX) data' : 'Lighthouse lab test';
    const rounded = Math.round(value * 1000) / 1000;
    const page = ctx.anyPage('home') ?? ctx.pages[0];
    const metric = {
      name: 'CLS (mobile)',
      value: rounded,
      threshold: CWV_THRESHOLDS.clsGood,
      comparator: '<' as const,
    };
    const note = `Mobile CLS measured at ${rounded} via PageSpeed Insights (${source}) for ${psi.url}.`;
    const evidence = page
      ? [page.evidenceMetric(metric, note)]
      : [{ kind: 'metric' as const, pageType: 'home' as const, pageUrl: psi.url, metric, note }];
    const summary = `Mobile CLS is ${rounded} (${source}).`;

    if (value < CWV_THRESHOLDS.clsGood) return result.pass(evidence, { summary });
    if (value < CWV_THRESHOLDS.clsPoor)
      return result.warning(evidence, { summary, confidence: 0.9 });
    return result.fail(evidence, { summary });
  },
});
