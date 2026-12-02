import { defineCheck } from '../../define-check';
import { evaluatePsiMetric } from '../../lib/psi-metric';

export default defineCheck({
  id: 'global.unused_javascript',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 2,
  defaultEffort: 3,
  version: 1,
  title: 'Little unused JavaScript is downloaded',
  whyItMatters:
    'JavaScript that is downloaded but never used still costs data and processing time on every visit.',
  fixGuide: {
    what: 'Reduce the amount of JavaScript loaded that the page does not use.',
    why: 'Lighthouse measures unused JavaScript bytes; leftover app code and large libraries are the usual cause on Shopify.',
    steps: [
      'Remove leftover code from uninstalled apps (ask your developer to check the theme layout and snippets).',
      'Disable app embeds you do not use.',
      'Ask your developer to load page-specific scripts only on the pages that need them.',
    ],
    freeOption: 'Clean up leftover app code and unused app embeds.',
    appOption: 'A developer review of theme scripts.',
    measure: 'Lighthouse unused JavaScript savings below 150 KB.',
  },
  evaluate(ctx) {
    return evaluatePsiMetric(ctx, {
      name: 'Unused JavaScript (mobile)',
      unit: 'bytes',
      good: 150_000,
      poor: 500_000,
      pick: (psi) =>
        psi.lab.unusedJsBytes != null ? { value: psi.lab.unusedJsBytes, field: false } : null,
      missing: 'PageSpeed Insights did not report unused JavaScript.',
      describe: (v, s) => `About ${v} of downloaded JavaScript is unused on mobile (${s}).`,
    });
  },
});
