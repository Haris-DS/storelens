import { defineCheck } from '../../define-check';
import { evaluatePsiMetric } from '../../lib/psi-metric';

export default defineCheck({
  id: 'global.render_blocking',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 3,
  version: 1,
  title: 'No render-blocking files delay the first paint',
  whyItMatters:
    'Stylesheets and scripts that must load before anything appears keep shoppers looking at a blank screen, especially on mobile networks.',
  fixGuide: {
    what: 'Remove or defer the CSS and JavaScript files that block the page from rendering.',
    why: 'Render-blocking resources directly delay the first paint and LCP; Lighthouse estimates the time they cost.',
    steps: [
      'Check which apps inject stylesheets or scripts in the page head (Theme settings → App embeds) and disable unused ones.',
      'Ask your developer to load app and font files asynchronously and inline only critical CSS.',
      'Limit custom web fonts to one or two families and weights.',
      'Re-test in PageSpeed Insights; the “Eliminate render-blocking resources” opportunity should shrink.',
    ],
    freeOption: 'Disable unused app embeds and extra font weights.',
    appOption: 'Speed apps can defer non-critical CSS/JS; test on a duplicate theme.',
    measure: 'Lighthouse render-blocking savings below 150ms; first paint and LCP improve.',
  },
  evaluate(ctx) {
    return evaluatePsiMetric(ctx, {
      name: 'Render-blocking savings (mobile)',
      unit: 'ms',
      good: 150,
      poor: 600,
      pick: (psi) =>
        psi.lab.renderBlockingMs != null ? { value: psi.lab.renderBlockingMs, field: false } : null,
      missing: 'PageSpeed Insights did not report render-blocking resources.',
      describe: (v, s) =>
        `Render-blocking files delay the first paint by about ${v} on mobile (${s}).`,
    });
  },
});
