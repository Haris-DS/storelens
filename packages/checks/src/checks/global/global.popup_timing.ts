import { defineCheck, result } from '../../define-check';
import {
  firstVisit,
  marketingPopups,
  popupEvidence,
  secs,
  seenAtFirstLook,
  shortWatchReason,
} from '../../lib/overlays';

/** Popups sooner than this interrupt shoppers before they have seen a product. */
const TOO_SOON_MS = 4_000;

export default defineCheck({
  id: 'global.popup_timing',
  category: 'mobile_ux',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Popups wait until the shopper is engaged (not in the first seconds)',
  whyItMatters:
    'A popup in the first seconds asks for an email before the shopper has seen a single product. Many close it — or the tab — and the first impression is an interruption instead of your offer.',
  fixGuide: {
    what: 'Delay the email/discount popup until the shopper shows interest (e.g. after 15–30 seconds, 40% scroll, a second page view, or exit intent on desktop).',
    why: 'Shoppers who have browsed are far more likely to sign up, and first-time visitors see your products first.',
    steps: [
      'Open your popup app’s display rules (Klaviyo / Privy / Omnisend / Shopify Forms → Behaviour).',
      'Replace “show immediately” with “after 15 seconds” or “after scrolling 40%”, and “on exit intent” for desktop.',
      'Suppress it on the cart and checkout pages and for returning subscribers.',
    ],
    freeOption: 'Display rules are included in all common popup apps.',
    appOption: 'An email capture app with behavioural triggers (category: email marketing).',
    measure: 'Popup sign-up rate and homepage bounce rate, 2 weeks before vs after.',
  },
  evaluate(ctx) {
    const page = firstVisit(ctx);
    const report = page?.capture.overlays;
    if (!page || !report) return result.notDetectable('Popups were not observed for this audit.');
    const popups = marketingPopups(report.popups);
    if (popups.length === 0) {
      // "No popup" is only worth saying after a long enough look.
      const short = shortWatchReason(report);
      if (short) return result.notDetectable(short);
      return result.pass([
        page.evidenceMissing(
          `No marketing popup appeared during the first ${secs(report.watchedMs)} of a first visit on mobile.`,
        ),
      ]);
    }
    const first = popups.reduce((a, b) => (b.appearedAfterMs < a.appearedAfterMs ? b : a));
    // Already open at our first look: it opened at that time or earlier.
    const atFirstLook = seenAtFirstLook(report, first);
    const ev = popupEvidence(
      page,
      first,
      atFirstLook
        ? `A ${first.kind} popup was already open when we first looked, ${secs(first.appearedAfterMs)} after the page started loading on mobile.`
        : `A ${first.kind} popup appeared ${secs(first.appearedAfterMs)} after the page started loading on mobile.`,
    );
    if (first.appearedAfterMs < TOO_SOON_MS)
      return result.fail([ev], {
        summary: atFirstLook
          ? `A popup interrupts shoppers within ${secs(first.appearedAfterMs)} of arriving, before they have seen a product.`
          : `A popup interrupts shoppers ${secs(first.appearedAfterMs)} after they arrive, before they have seen a product.`,
      });
    if (atFirstLook)
      return result.notDetectable(
        `A popup was already open when we first looked, ${secs(first.appearedAfterMs)} after the page started loading (the page was slow to load), so how soon it appears could not be measured.`,
      );
    return result.pass([ev]);
  },
});
