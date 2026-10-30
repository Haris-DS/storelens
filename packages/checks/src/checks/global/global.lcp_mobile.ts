import { CWV_THRESHOLDS } from '@storelens/shared';
import { defineCheck, result } from '../../define-check.js';

/**
 * Mobile Largest Contentful Paint from PageSpeed Insights. Prefers CrUX field data (real
 * users) and falls back to the Lighthouse lab value, labelling which one was used.
 */
export default defineCheck({
  id: 'global.lcp_mobile',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 4,
  defaultEffort: 3,
  version: 1,
  title: 'Mobile page loads fast (LCP under 2.5s)',
  whyItMatters:
    'Shoppers abandon slow pages before they see your products; every extra second of load time on mobile costs conversions.',
  fixGuide: {
    what: 'Bring the mobile Largest Contentful Paint (the time until the main hero image or heading appears) under 2.5 seconds on your homepage and product pages.',
    why: 'LCP is the speed metric that best tracks what shoppers feel. Google uses it for ranking too, so slow LCP costs both traffic and sales.',
    steps: [
      'In Shopify admin go to Online Store → Themes → Customize and open the homepage.',
      'Click the hero/banner section. Reduce the image to the size it is displayed at (a 1600px-wide image is plenty for a full-width hero) and re-upload it; Shopify serves WebP automatically.',
      'In the same section, turn off “lazy load” for the first image if your theme ({{themeName}}) offers that setting — the first image must load immediately.',
      'Go to Online Store → Themes → … → Edit code is NOT needed: instead open Apps and uninstall any app you no longer use. Each app adds scripts that delay the page.',
      'Open Settings → Apps and sales channels → Develop apps only if you need to find leftover scripts; otherwise remove unused “App embeds” under Theme settings → App embeds.',
      'Replace slideshows above the fold with a single static hero image; carousels load several large images at once.',
      'Re-test on https://pagespeed.web.dev with your store URL after each change.',
    ],
    freeOption:
      'Compress and resize hero images (free tools: Squoosh, TinyPNG), remove unused apps and app embeds, and use a single static hero instead of a slideshow.',
    appOption:
      'A theme speed / image optimization app (category: speed optimization) can compress images in bulk and defer non-critical scripts. Review any change on a test theme first.',
    measure:
      'Mobile LCP in PageSpeed Insights (field data if available) should drop below 2.5s. Watch mobile conversion rate in Shopify Analytics over the following 2–4 weeks.',
  },
  evaluate(ctx) {
    const psi = ctx.psi?.home.mobile ?? ctx.psi?.product.mobile ?? null;
    if (!psi)
      return result.notDetectable('PageSpeed Insights data was not available for this store.');

    const field = psi.field?.lcpMs ?? null;
    const lab = psi.lab.lcpMs;
    const value = field ?? lab;
    if (value === null) return result.notDetectable('PageSpeed Insights returned no LCP value.');

    const source = field !== null ? 'real-user (CrUX) data' : 'Lighthouse lab test';
    const seconds = (value / 1000).toFixed(1);
    const page = ctx.anyPage('home') ?? ctx.pages[0];
    const evidence = page
      ? [
          page.evidenceMetric(
            {
              name: 'LCP (mobile)',
              value: Math.round(value),
              unit: 'ms',
              threshold: CWV_THRESHOLDS.lcpGoodMs,
              comparator: '<',
            },
            `Mobile LCP measured at ${seconds}s via PageSpeed Insights (${source}) for ${psi.url}.`,
          ),
        ]
      : [
          {
            kind: 'metric' as const,
            pageType: 'home' as const,
            pageUrl: psi.url,
            metric: {
              name: 'LCP (mobile)',
              value: Math.round(value),
              unit: 'ms',
              threshold: CWV_THRESHOLDS.lcpGoodMs,
              comparator: '<' as const,
            },
            note: `Mobile LCP measured at ${seconds}s via PageSpeed Insights (${source}).`,
          },
        ];

    const summary = `Mobile LCP is ${seconds}s (${source}).`;
    if (value < CWV_THRESHOLDS.lcpGoodMs) return result.pass(evidence, { summary });
    if (value < CWV_THRESHOLDS.lcpPoorMs)
      return result.warning(evidence, { summary, confidence: 0.9 });
    return result.fail(evidence, { summary, impact: 5 });
  },
});
