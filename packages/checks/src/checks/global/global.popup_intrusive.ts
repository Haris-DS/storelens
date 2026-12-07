import { defineCheck, result } from '../../define-check';
import { firstVisit, popupEvidence, secs, shortWatchReason } from '../../lib/overlays';

/** Close buttons smaller than this are hard to hit on a phone (Apple/Google guidance ~44/48px). */
const MIN_CLOSE_PX = 32;

export default defineCheck({
  id: 'global.popup_intrusive',
  category: 'mobile_ux',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['trust_risk'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'Mobile popups are easy to close and do not stack',
  whyItMatters:
    'A full-screen popup with a tiny close button, or several popups in a row, traps mobile shoppers. Google also treats intrusive mobile interstitials as a ranking negative.',
  fixGuide: {
    what: 'Make mobile popups a bottom sheet or a smaller card with a large close button, and never show more than one at a time.',
    why: 'Shoppers who can dismiss a popup easily keep browsing; trapped shoppers leave.',
    steps: [
      'In your popup app, switch the mobile layout to a bottom “slide-in” or “flyout” instead of full screen.',
      'Make the close (×) target at least 44×44 px, with a visible “No thanks” text link.',
      'Sequence popups: cookie notice first, marketing popup only after it is answered — never two at once.',
    ],
    freeOption: 'Mobile layout and close-button settings in your popup app.',
    appOption: 'An email capture app with separate mobile designs (category: email marketing).',
    measure: 'Popup close rate vs sign-up rate, and mobile bounce rate on the landing page.',
  },
  evaluate(ctx) {
    const page = firstVisit(ctx);
    const report = page?.capture.overlays;
    if (!page || !report) return result.notDetectable('Popups were not observed for this audit.');
    const popups = report.popups;
    // Problems with popups we saw are real however long we watched; "no (bad) popup" is not.
    const short = shortWatchReason(report);
    if (popups.length === 0) {
      if (short) return result.notDetectable(short);
      return result.pass([
        page.evidenceMissing(
          `No popup appeared during the first ${secs(report.watchedMs)} of a first visit on mobile.`,
        ),
      ]);
    }
    const problems: string[] = [];
    const evidence = [];
    for (const p of popups) {
      const issues: string[] = [];
      if (p.kind !== 'cookie' && p.coverage >= 0.7)
        issues.push(`covers ${Math.round(p.coverage * 100)}% of the screen`);
      if (!p.close) issues.push('has no visible close button');
      else if (Math.min(p.close.w, p.close.h) < MIN_CLOSE_PX)
        issues.push(`has a small ${p.close.w}×${p.close.h}px close button`);
      if (issues.length) problems.push(`${p.kind} popup ${issues.join(', ')}`);
      evidence.push(
        popupEvidence(
          page,
          p,
          issues.length
            ? `This ${p.kind} popup ${issues.join(' and ')}.`
            : `This ${p.kind} popup is easy to close.`,
        ),
      );
    }
    const marketing = popups.filter((p) => p.kind !== 'cookie');
    if (popups.length >= 2) problems.push(`${popups.length} popups appeared in the first seconds`);
    if (problems.length === 0) {
      if (short) return result.notDetectable(short);
      return result.pass(evidence.slice(0, 3));
    }
    const severe = marketing.some((p) => !p.close || p.coverage >= 0.9) || popups.length >= 3;
    const summary = `On mobile: ${problems.join('; ')}.`.slice(0, 300);
    return severe
      ? result.fail(evidence.slice(0, 3), { summary })
      : result.warning(evidence.slice(0, 3), { summary });
  },
});
