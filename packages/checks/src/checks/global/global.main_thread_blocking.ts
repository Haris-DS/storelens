import { defineCheck } from '../../define-check';
import { evaluatePsiMetric } from '../../lib/psi-metric';

export default defineCheck({
  id: 'global.main_thread_blocking',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 3,
  version: 1,
  title: 'JavaScript does not freeze the page on mobile (TBT under 200ms)',
  whyItMatters:
    'Heavy JavaScript freezes the page while it loads, so early taps on menus, images or Add to cart do nothing — a frustrating first impression on mobile.',
  fixGuide: {
    what: 'Reduce Total Blocking Time (the time JavaScript freezes the page while loading) on mobile below 200ms.',
    why: 'Total Blocking Time is the lab measure most closely linked to slow interactions; on Shopify most of it comes from apps and third-party scripts.',
    steps: [
      'List installed apps and app embeds; remove or disable what you do not use.',
      'Move marketing tags (analytics, pixels) into Shopify’s Customer Events where possible instead of theme scripts.',
      'Ask your developer to defer non-critical scripts and remove duplicate libraries.',
      'Re-test in PageSpeed Insights (mobile) after each change.',
    ],
    freeOption: 'Remove unused apps and embeds; consolidate tracking into Shopify Customer Events.',
    appOption: 'A script-deferral / speed app can delay non-critical JavaScript; test carefully.',
    measure: 'Mobile Total Blocking Time in PageSpeed Insights below 200ms.',
  },
  evaluate(ctx) {
    return evaluatePsiMetric(ctx, {
      name: 'Total blocking time (mobile)',
      unit: 'ms',
      good: 200,
      poor: 600,
      pick: (psi) => (psi.lab.tbtMs != null ? { value: psi.lab.tbtMs, field: false } : null),
      missing: 'PageSpeed Insights returned no Total Blocking Time.',
      describe: (v, s) => `JavaScript freezes the mobile page for ${v} while loading (${s}).`,
    });
  },
});
