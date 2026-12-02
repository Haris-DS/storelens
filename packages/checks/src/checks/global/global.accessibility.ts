import { defineCheck, result } from '../../define-check';

const SEVERE = new Set(['serious', 'critical']);

export default defineCheck({
  id: 'global.accessibility',
  category: 'mobile_ux',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['trust_risk'],
  defaultImpact: 3,
  defaultEffort: 3,
  version: 1,
  title: 'No serious accessibility problems (automated WCAG scan)',
  whyItMatters:
    'Low-contrast text, unlabelled buttons and images without descriptions make the store hard to use for many shoppers — including anyone on a phone in bright light — and create legal risk in markets with accessibility laws.',
  fixGuide: {
    what: 'Fix the accessibility problems the automated scan found, starting with the serious ones (contrast, button and form labels, image descriptions).',
    why: 'Accessible stores are easier for everyone to use, and accessibility laws (such as the ADA in the US and the European Accessibility Act) apply to online shops.',
    steps: [
      'Work through the issues listed in the evidence, most affected elements first.',
      'Contrast: darken light-grey text and buttons until they pass (aim for 4.5:1); in {{themeName}} adjust colours under Theme settings → Colors.',
      'Buttons and links without names: add visible text or an accessible label (common on icon-only cart, search and menu buttons).',
      'Images: add alt text in Shopify Admin → Products → media → Add alt text.',
      'Form fields: give every input a visible label (newsletter, search, quantity).',
      'Re-run the audit to confirm, and test once with a screen reader for the checkout path.',
    ],
    freeOption:
      'Fix contrast and alt text in theme settings and product media; no app needed. Browser extensions like axe DevTools show each issue.',
    appOption:
      'Avoid overlay widgets that claim instant compliance; fix the theme itself (a developer can do this in a few hours for most stores).',
    measure: 'Number of serious and critical issues in the next audit (target zero).',
  },
  evaluate(ctx) {
    const scanned = ctx.pages.filter((p) => p.device === 'mobile' && p.capture.a11y);
    if (scanned.length === 0)
      return result.notDetectable('The accessibility scan did not run on this audit.');

    // Merge the same rule across pages: total affected elements and the worst page for evidence.
    const byRule = new Map<
      string,
      {
        help: string;
        impact: string | null;
        nodes: number;
        pages: Set<string>;
        page: (typeof scanned)[number];
        target?: string;
      }
    >();
    for (const page of scanned) {
      for (const v of page.capture.a11y?.violations ?? []) {
        const e = byRule.get(v.id) ?? {
          help: v.help,
          impact: v.impact,
          nodes: 0,
          pages: new Set<string>(),
          page,
          target: v.targets[0],
        };
        e.nodes += v.nodes;
        e.pages.add(page.pageType);
        byRule.set(v.id, e);
      }
    }
    const rules = [...byRule.entries()].sort(
      (a, b) =>
        Number(SEVERE.has(b[1].impact ?? '')) - Number(SEVERE.has(a[1].impact ?? '')) ||
        b[1].nodes - a[1].nodes,
    );
    const first = scanned[0];
    if (!first) return result.notDetectable('The accessibility scan did not run on this audit.');
    if (rules.length === 0) {
      return result.pass(
        [
          first.evidenceMetric(
            { name: 'Accessibility issues found', value: 0 },
            `The automated WCAG 2 A/AA scan found no issues on ${scanned.length} mobile page(s).`,
          ),
        ],
        { summary: 'No automated accessibility issues found.' },
      );
    }

    const evidence = rules.slice(0, 5).map(([id, r]) => {
      const note = `${r.help} — ${r.nodes} element(s) on the ${[...r.pages].join(', ')} page(s) (${r.impact ?? 'unrated'}, rule ${id}).`;
      const el = r.target ? r.page.select(r.target)[0] : undefined;
      return el ? r.page.evidenceFor(el, note) : r.page.evidenceText(id, note);
    });
    const severe = rules.filter(([, r]) => SEVERE.has(r.impact ?? ''));
    const affected = rules.reduce((n, [, r]) => n + r.nodes, 0);
    const summary = `${rules.length} accessibility issue type(s) on ${affected} element(s)${severe.length ? `, ${severe.length} serious` : ''}.`;
    return severe.length > 0
      ? result.fail(evidence, { summary })
      : result.warning(evidence, { summary });
  },
});
