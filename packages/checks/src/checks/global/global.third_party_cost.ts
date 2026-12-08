import { defineCheck } from '../../define-check';
import { evaluatePsiMetric } from '../../lib/psi-metric';

export default defineCheck({
  id: 'global.third_party_cost',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 3,
  version: 1,
  title: 'Third-party scripts do not slow the page down',
  whyItMatters:
    'Every app, chat widget and tracking tag competes with your product page for the shopper’s phone; too many make the store feel sluggish.',
  fixGuide: {
    what: 'Reduce the main-thread time taken by third-party scripts (apps, widgets, tags).',
    why: 'Lighthouse measures how long third-party code blocks the main thread; on Shopify this is usually the biggest controllable speed cost.',
    steps: [
      'Review the third-party list in PageSpeed Insights (“Reduce the impact of third-party code”).',
      'Remove apps and widgets that do not earn their keep; prefer apps built with theme app extensions.',
      'Load chat and review widgets only where needed, or on interaction.',
      'Consolidate tracking through Google Tag Manager or Shopify Customer Events instead of separate scripts.',
    ],
    freeOption: 'Remove unused apps, widgets and duplicate tracking tags.',
    appOption: 'Tag management through GTM or Shopify Customer Events.',
    measure: 'Third-party blocking time in PageSpeed Insights below 250ms.',
  },
  evaluate(ctx) {
    return evaluatePsiMetric(ctx, {
      name: 'Third-party blocking time (mobile)',
      unit: 'ms',
      good: 250,
      poor: 1000,
      pick: (psi) =>
        psi.lab.thirdPartyBlockingMs != null
          ? { value: psi.lab.thirdPartyBlockingMs, field: false }
          : null,
      missing: 'PageSpeed Insights did not report third-party cost.',
      describe: (v, s) => `Third-party scripts block the mobile page for about ${v} (${s}).`,
    });
  },
});
