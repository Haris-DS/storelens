import { defineCheck } from '../../define-check';
import { evaluatePsiMetric } from '../../lib/psi-metric';

export default defineCheck({
  id: 'global.image_delivery',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Images are served efficiently (modern formats, right size, lazy-loaded)',
  whyItMatters:
    'Oversized images, or images below the fold that load up front, waste mobile data and slow down the page shoppers are waiting to see.',
  fixGuide: {
    what: 'Serve images at the size they are displayed, in modern formats, and lazy-load images below the fold.',
    why: 'Images are usually the heaviest part of a Shopify page; Lighthouse measures how many bytes could be saved.',
    steps: [
      'Re-upload hero and banner images at the size they display (around 1600–2000px wide for full-width).',
      'Make sure theme sections use Shopify’s responsive image settings rather than fixed large images.',
      'Keep lazy loading on for images below the fold (most Online Store 2.0 themes do this by default).',
      'Replace large GIFs with short videos or static images.',
      'Re-test in PageSpeed Insights.',
    ],
    freeOption: 'Resize and compress images before uploading (Squoosh, TinyPNG).',
    appOption: 'An image-optimization app can compress existing images in bulk.',
    measure: 'Lighthouse image savings (modern formats, offscreen, sizing) below 100 KB.',
  },
  evaluate(ctx) {
    return evaluatePsiMetric(ctx, {
      name: 'Image savings (mobile)',
      unit: 'bytes',
      good: 100_000,
      poor: 500_000,
      pick: (psi) =>
        psi.lab.imageSavingsBytes != null
          ? { value: psi.lab.imageSavingsBytes, field: false }
          : null,
      missing: 'PageSpeed Insights did not report image savings.',
      describe: (v, s) => `About ${v} of image data could be saved on mobile (${s}).`,
    });
  },
});
