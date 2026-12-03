import { defineCheck, result } from '../../define-check';
import { detectTools } from '../../lib/tools';

export default defineCheck({
  id: 'global.ab_testing_ready',
  category: 'measurement',
  pageType: 'home',
  devices: ['mobile', 'desktop'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 2,
  defaultEffort: 2,
  version: 1,
  title: 'An A/B testing tool is in place to prove changes increase sales',
  whyItMatters:
    'Without a test, a sales change after a redesign could be seasonality or ads. An A/B test splits traffic so you know the change itself made the difference.',
  fixGuide: {
    what: 'Set up a Shopify-compatible A/B testing tool and run the first test from this report’s test plan.',
    why: 'Testing protects revenue (losing ideas are caught early) and proves which changes pay off.',
    steps: [
      'Pick a tool that fits Shopify (theme tests, price or shipping tests).',
      'Start with one high-traffic page (best-selling product page or homepage).',
      'Run each test for at least two full weeks and until the planned sample size is reached.',
    ],
    freeOption:
      'Shopify theme duplicates with a before/after comparison (weaker than a true split test).',
    appOption: 'An A/B testing app for Shopify (category: A/B testing).',
    measure: 'Each test reports conversion rate and revenue per visitor for control vs variant.',
  },
  evaluate(ctx) {
    const page = ctx.anyPage('home') ?? ctx.pages[0];
    if (!page) return result.notDetectable('No page could be captured.');
    const tool = detectTools(ctx, ['testing'])[0];
    if (tool)
      return result.pass([
        tool.page.evidenceText(tool.name, `${tool.name} is installed: changes can be A/B tested.`),
      ]);
    return result.warning(
      [
        page.evidenceMissing(
          'No A/B testing tool (VWO, Optimizely, Convert, AB Tasty, Intelligems, Shoplift) was found, so changes cannot be proven with a split test yet.',
        ),
      ],
      { summary: 'No A/B testing tool: improvements cannot yet be proven with a split test.' },
    );
  },
});
