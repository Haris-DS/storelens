import { defineCheck, result } from '../../define-check';

export default defineCheck({
  id: 'landing.seo_basics',
  category: 'navigation_discovery',
  pageType: 'landing',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 1,
  title: 'Your page has a clear title, description and one main heading',
  whyItMatters:
    'Content pages are often found through Google. A clear title, a written meta description and one main heading help the page rank and earn the click.',
  fixGuide: {
    what: 'Give the page a 30–60 character title, a 70–160 character meta description and exactly one H1 heading.',
    why: 'Search engines show the title and description in results; the H1 tells them what the page is about.',
    steps: [
      'Online Store → Pages (or Blog posts) → open this page.',
      'Scroll to “Search engine listing” → Edit: write the page title and meta description.',
      'Make sure the page has one main heading (the page title usually is the H1) and use H2 for sections.',
    ],
    freeOption: 'Built into Shopify’s page editor.',
    appOption: 'An SEO app can bulk-check titles and descriptions.',
    measure: 'Impressions and clicks for this page in Google Search Console.',
  },
  evaluate(ctx) {
    const page = ctx.page('landing', 'mobile') ?? ctx.page('landing', 'desktop');
    if (!page) return result.notDetectable('Your page could not be captured.');
    const title = page.capture.dom.title.trim();
    const description = (page.$('meta[name="description"]').attr('content') ?? '').trim();
    const h1s = page.capture.dom.headings.filter((h) => h.level === 1);
    const issues: string[] = [];
    if (title.length < 10) issues.push('the title is missing or too short');
    else if (title.length > 70)
      issues.push(`the title is ${title.length} characters (over 70 gets cut off)`);
    if (description.length === 0) issues.push('there is no meta description');
    else if (description.length < 50) issues.push('the meta description is very short');
    if (h1s.length === 0) issues.push('there is no H1 heading');
    else if (h1s.length > 1) issues.push(`there are ${h1s.length} H1 headings`);

    const ev = page.evidenceText(title || '(no title)', `Page title: “${title || 'none'}”.`);
    if (issues.length === 0)
      return result.pass([ev], { summary: 'Title, meta description and H1 are in place.' });
    const summary = `SEO basics: ${issues.join('; ')}.`;
    return issues.length >= 2 || description.length === 0
      ? result.fail([ev], { summary })
      : result.warning([ev], { summary });
  },
});
