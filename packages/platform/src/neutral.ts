import type { FixGuide } from '@storelens/shared';

/**
 * Turn Shopify-specific wording in shared guide text (what/why/options/measure) into
 * platform-neutral wording. Steps are never rewritten this way — they are either written for
 * the platform or replaced by `neutralSteps` — because a half-translated menu path is worse
 * than an honest generic one.
 */
const REPLACEMENTS: Array<[RegExp, string]> = [
  [/Shopify Analytics/g, 'your analytics (GA4 or your platform’s reports)'],
  [/the Shopify App Store/g, 'your platform’s plugin/app directory'],
  [/Shopify App Store/g, 'plugin/app directory'],
  [/Shop Pay/g, 'one-tap wallets'],
  [/theme editor/g, 'site editor'],
  [/Online Store → Themes → Customize/g, 'your theme/site editor'],
  [/\bShopify\b/g, 'your platform'],
];

export function neutralizeText(text: string): string {
  return REPLACEMENTS.reduce((t, [re, rep]) => t.replace(re, rep), text);
}

/** Platform-neutral steps derived from the guide's own "what" — used when no override exists. */
export function neutralSteps(guide: FixGuide, editor: string): string[] {
  return [
    `Open ${editor} and find the template or layout for the page this finding is about.`,
    `Make this change: ${neutralizeText(guide.what)}`,
    'Use a built-in theme setting first; if there is none, choose a well-reviewed plugin or extension for this category (see the app option below).',
    'Preview on a phone and on desktop, then publish and re-run the StoreLens audit to confirm the fix.',
  ];
}
