import { defineCheck, result } from '../../define-check';
import { detectTools, networkObserved } from '../../lib/tools';

export default defineCheck({
  id: 'global.behaviour_analytics',
  category: 'measurement',
  pageType: 'home',
  devices: ['mobile', 'desktop'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Heatmaps and session recordings are running (Microsoft Clarity, Hotjar or similar)',
  whyItMatters:
    'Heatmaps and recordings show what shoppers actually do — where they stop scrolling, what they tap that isn’t clickable, where they rage-click — which numbers alone cannot explain.',
  fixGuide: {
    what: 'Install a heatmap and session-recording tool and review recordings of visitors who added to cart but did not buy.',
    why: 'It turns “conversion is low” into specific, fixable moments of friction.',
    steps: [
      'Create a free Microsoft Clarity project for the store domain.',
      'Shopify admin → Settings → Customer events → Add custom pixel, or add the Clarity app from the Shopify App Store.',
      'After 3–7 days, review mobile heatmaps for the homepage and best-selling product page, and filter recordings by “rage clicks” and “quick backs”.',
    ],
    freeOption: 'Microsoft Clarity is free with no traffic limit.',
    appOption: 'Hotjar, Lucky Orange or Mouseflow (category: heatmaps & recordings).',
    measure: 'Recordings appear in the tool within an hour of installation.',
  },
  evaluate(ctx) {
    const page = ctx.anyPage('home') ?? ctx.pages[0];
    if (!page) return result.notDetectable('No page could be captured.');
    const tools = detectTools(ctx, ['behaviour']);
    const best = tools.find((t) => t.status === 'firing') ?? tools[0];
    if (best?.status === 'firing')
      return result.pass([
        best.page.evidenceText(
          best.name,
          `${best.name} recorded our visit (heatmaps / recordings are running).`,
        ),
      ]);
    if (best)
      return result.warning(
        [
          best.page.evidenceText(
            best.name,
            `${best.name} is installed but sent nothing while we browsed — it may wait for cookie consent or be paused.`,
          ),
        ],
        { summary: `${best.name} is installed but did not record our visit.` },
      );
    if (!networkObserved(ctx))
      return result.notDetectable('Network traffic was not recorded for this audit.');
    return result.fail(
      [
        page.evidenceMissing(
          'No heatmap or session-recording tool (Microsoft Clarity, Hotjar, Lucky Orange, Mouseflow, FullStory, Crazy Egg, Contentsquare) was found.',
        ),
      ],
      { summary: 'No heatmaps or session recordings: you cannot see where shoppers get stuck.' },
    );
  },
});
