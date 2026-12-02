import { defineCheck } from '../../define-check';
import { evaluatePsiMetric } from '../../lib/psi-metric';

export default defineCheck({
  id: 'global.inp_mobile',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 4,
  defaultEffort: 3,
  version: 1,
  title: 'Taps and clicks respond quickly on mobile (INP under 200ms)',
  whyItMatters:
    'When buttons, variant pickers or the cart react slowly, shoppers tap again, get confused or give up — slow interactions quietly cost add-to-carts.',
  fixGuide: {
    what: 'Bring mobile Interaction to Next Paint (how quickly the page responds to taps) under 200ms.',
    why: 'INP is Google’s Core Web Vital for responsiveness. It is measured from real Chrome users, so it reflects what your shoppers actually feel.',
    steps: [
      'Open Theme settings → App embeds and switch off embeds you do not need; each one adds JavaScript that runs on every tap.',
      'Uninstall apps you no longer use (Settings → Apps and sales channels); uninstalling usually removes their scripts.',
      'Load chat widgets, pop-up builders and review carousels only on the pages that need them (each app’s settings).',
      'Ask your developer to profile slow interactions (variant selection, add to cart, menu) with Chrome DevTools Performance.',
      'Re-check INP in PageSpeed Insights after 28 days (field data is a rolling 28-day window).',
    ],
    freeOption: 'Remove unused apps and app embeds; reduce third-party widgets on product pages.',
    appOption:
      'A script-management or speed app can defer non-critical scripts; test on a duplicate theme first.',
    measure:
      'Field INP in PageSpeed Insights (p75, mobile) below 200ms; watch mobile add-to-cart rate.',
  },
  evaluate(ctx) {
    return evaluatePsiMetric(ctx, {
      name: 'INP (mobile)',
      unit: 'ms',
      good: 200,
      poor: 500,
      pick: (psi) => (psi.field?.inpMs != null ? { value: psi.field.inpMs, field: true } : null),
      missing:
        'Not enough real-user traffic for Chrome to report INP (it is only available from field data).',
      describe: (v, s) => `Mobile INP is ${v} (${s}).`,
    });
  },
});
