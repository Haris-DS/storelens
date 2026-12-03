import { defineCheck, result } from '../../define-check';
import { detectTools, networkObserved } from '../../lib/tools';

export default defineCheck({
  id: 'global.analytics_ga4',
  category: 'measurement',
  pageType: 'home',
  devices: ['mobile', 'desktop'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Google Analytics 4 is installed and sending data',
  whyItMatters:
    'Without GA4 you cannot see where visitors come from, which pages lose them or which campaigns sell — every growth decision becomes a guess.',
  fixGuide: {
    what: 'Install GA4 through Shopify’s Google & YouTube channel (or Google Tag Manager) and confirm page views and purchases arrive.',
    why: 'GA4 shows the funnel (sessions → product views → add to cart → checkout → purchase) so you can find the step where sales leak.',
    steps: [
      'Shopify admin → Sales channels → Google & YouTube → connect your Google account and GA4 property.',
      'Check Settings → Customer events: the Google pixel should be “Connected”.',
      'In GA4 → Reports → Realtime, open the store in another tab and confirm your visit appears.',
      'Mark “purchase” as a key event so revenue reports work.',
    ],
    freeOption: 'GA4 and the Google & YouTube channel are free.',
    appOption: 'A server-side tracking app (category: analytics) for more complete data.',
    measure:
      'GA4 Realtime shows your own visit within a minute; purchases appear in Monetisation reports.',
  },
  evaluate(ctx) {
    const page = ctx.anyPage('home') ?? ctx.pages[0];
    if (!page) return result.notDetectable('No page could be captured.');
    const ga4 = detectTools(ctx, ['analytics']).find((t) => t.key === 'ga4');
    if (ga4?.status === 'firing')
      return result.pass([
        ga4.page.evidenceText(
          'google-analytics.com/g/collect',
          'GA4 sent page-view data while we browsed the store.',
        ),
      ]);
    if (ga4)
      return result.warning(
        [
          ga4.page.evidenceText(
            'gtag / GA4 script',
            'The GA4 tag is in the page but sent no data while we browsed. It may wait for cookie consent — check GA4 Realtime to confirm visits are counted.',
          ),
        ],
        { summary: 'GA4 is installed but we saw no data being sent.' },
      );
    if (!networkObserved(ctx))
      return result.notDetectable('Network traffic was not recorded for this audit.');
    return result.fail(
      [
        page.evidenceMissing(
          'No GA4 tag or GA4 data was found on any page we visited. Without it you cannot see where visitors drop off.',
        ),
      ],
      { summary: 'No Google Analytics 4 found: you cannot see where shoppers leave.' },
    );
  },
});
