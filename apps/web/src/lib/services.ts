/**
 * What a StoreLens account includes today, and what is on the roadmap. Shown on the sign-in page
 * and the landing page. Keep "available" strictly to shipped features; everything else is
 * labelled as coming soon so nothing is over-promised.
 */
export interface ServiceItem {
  icon:
    | 'scan'
    | 'list'
    | 'file'
    | 'users'
    | 'globe'
    | 'history'
    | 'plug'
    | 'chart'
    | 'card'
    | 'compare'
    | 'bell'
    | 'palette';
  title: string;
  body: string;
}

export const AVAILABLE_SERVICES: ServiceItem[] = [
  {
    icon: 'palette',
    title: 'Shopify theme detector',
    body: 'See which theme and version any Shopify store runs — free, no sign-up.',
  },
  {
    icon: 'scan',
    title: 'Store audits',
    body: 'CRO, UX, performance, SEO and analytics checks on real mobile and desktop pages.',
  },
  {
    icon: 'list',
    title: 'Prioritized fix list',
    body: 'Every issue ranked Critical → Low, with evidence, why it matters and what to change.',
  },
  {
    icon: 'users',
    title: 'Audience & market playbooks',
    body: 'Labelled hypotheses about who buys and country-specific CRO advice.',
  },
  {
    icon: 'file',
    title: 'Shareable & PDF reports',
    body: 'Send a read-only link to your team or download the report as a PDF.',
  },
  {
    icon: 'history',
    title: 'Audit history',
    body: 'Every audit you run stays in your dashboard for your plan’s history window.',
  },
];

export const COMING_SOON_SERVICES: ServiceItem[] = [
  {
    icon: 'plug',
    title: 'Shopify connection',
    body: 'Read-only store data for real conversion and order metrics.',
  },
  {
    icon: 'chart',
    title: 'GA4 integration',
    body: 'Real visitor demographics and funnels in place of hypotheses.',
  },
  {
    icon: 'compare',
    title: 'Audit comparison',
    body: 'See what improved and what regressed between two audits.',
  },
  {
    icon: 'bell',
    title: 'Scheduled re-audits',
    body: 'Automatic monthly audits with alerts when scores drop.',
  },
  {
    icon: 'card',
    title: 'Online payments',
    body: 'Self-serve card checkout for plan upgrades.',
  },
  {
    icon: 'palette',
    title: 'White-label reports',
    body: 'Your agency’s logo and colours on client reports.',
  },
];
