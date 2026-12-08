import type { ElementSnapshot } from '@storelens/shared';
import { defineCheck, result } from '../../define-check';
import type { PageView } from '../../context';
import { POLICY_PATHS, POLICY_TEXT } from '../../lib/text';

type PolicyKey = keyof typeof POLICY_PATHS;
const REQUIRED: PolicyKey[] = ['shipping', 'returns', 'privacy', 'contact'];
const LABELS: Record<PolicyKey, string> = {
  shipping: 'Shipping policy',
  returns: 'Returns / refund policy',
  privacy: 'Privacy policy',
  terms: 'Terms of service',
  contact: 'Contact page',
};

function findPolicyLink(
  page: PageView,
  key: PolicyKey,
  scope?: ElementSnapshot,
): ElementSnapshot | undefined {
  const pool = scope ? page.descendantsOf(scope) : [...page.elements];
  return pool.find(
    (e) =>
      e.tag === 'a' &&
      e.href !== undefined &&
      (POLICY_PATHS[key].test(e.href) ||
        // A short, clearly labelled link ("Returns & Exchanges", "Shipping") counts wherever it
        // points: help centres (/help/…, help.store.com), returns portals
        // (returns.store.com) and helpdesk apps are common. Product, collection and account
        // links are excluded so promo copy like "Free shipping on all tees" does not count.
        (POLICY_TEXT[key].test(e.text) &&
          e.text.length <= 40 &&
          !/\/(products|collections|account|cart)(\/|$|\?)/i.test(e.href))),
  );
}

export default defineCheck({
  id: 'global.policies_linked',
  category: 'trust',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Shipping, returns, privacy and contact pages are linked in the footer',
  whyItMatters:
    'Before paying, shoppers look for how long shipping takes and whether they can return the item; missing policies read as “risky store”.',
  fixGuide: {
    what: 'Link your shipping policy, returns/refund policy, privacy policy and contact page from the footer on every page.',
    why: 'These four links answer the questions that stop first-time buyers. They are also required by payment providers and ad platforms.',
    steps: [
      'In Shopify admin go to Settings → Policies. Fill in Refund policy, Privacy policy, Terms of service and Shipping policy (Shopify provides templates — edit them to match what you actually do).',
      'Create a contact page: Online Store → Pages → Add page, choose the “contact” template, title it “Contact us”.',
      'Go to Online Store → Navigation → Footer menu → Add menu item. Add “Shipping”, “Returns & Refunds”, “Privacy Policy”, “Terms of Service” (pick each under Policies) and “Contact us” (under Pages).',
      'Open Online Store → Themes → Customize → Footer section and make sure the Footer menu is selected in the menu setting.',
      'On a phone, scroll to the footer and tap each link to confirm it opens.',
    ],
    freeOption: 'Shopify’s built-in policy pages and footer menu — no app needed.',
    appOption:
      'Not needed. If you want a richer help experience, a FAQ / help-center app (category: customer support) can complement, not replace, the footer links.',
    measure:
      'Fewer “where is my order / can I return this” messages, and a lower checkout abandonment rate in Shopify Analytics → Sessions by checkout step.',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile') ?? ctx.page('home', 'desktop');
    if (!page) return result.notDetectable('The homepage could not be captured.');

    const footer = page.footer();
    const found: Partial<Record<PolicyKey, ElementSnapshot>> = {};
    const missing: PolicyKey[] = [];
    for (const key of REQUIRED) {
      const inFooter = footer ? findPolicyLink(page, key, footer) : undefined;
      const anywhere = inFooter ?? findPolicyLink(page, key);
      if (anywhere) found[key] = anywhere;
      else missing.push(key);
    }

    const evidence = [];
    for (const key of REQUIRED) {
      const el = found[key];
      if (el) {
        evidence.push(page.evidenceFor(el, `${LABELS[key]} is linked (“${el.text || el.href}”).`));
      }
    }
    if (missing.length > 0) {
      evidence.push(
        page.evidenceMissing(
          `${missing.map((k) => LABELS[k]).join(', ')} ${missing.length === 1 ? 'is' : 'are'} not linked from the footer${footer ? '' : ' (no footer region was detected)'}.`,
          footer ? footer.box : undefined,
        ),
      );
    }

    if (missing.length === 0) {
      return result.pass(evidence, { summary: 'All four policy pages are linked.' });
    }
    const summary = `Missing: ${missing.map((k) => LABELS[k].toLowerCase()).join(', ')}.`;
    if (missing.length >= 3) return result.fail(evidence, { summary, impact: 4 });
    if (missing.includes('shipping') || missing.includes('returns'))
      return result.fail(evidence, { summary });
    return result.warning(evidence, { summary });
  },
});
