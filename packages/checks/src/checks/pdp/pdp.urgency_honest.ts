import { defineCheck, result } from '../../define-check.js';
import { COUNTDOWN_RE, URGENCY_RE } from '../../lib/text.js';

const EVERGREEN_HINTS_RE = /\b(resets?|every (day|visitor|session)|evergreen|fake|random)\b/i;

export default defineCheck({
  id: 'pdp.urgency_honest',
  category: 'trust',
  pageType: 'product',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['trust_risk'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 1,
  title: 'Urgency cues are present and honest (no fake countdowns)',
  whyItMatters:
    'Real stock or deadline information helps shoppers decide now; fake “sale ends in 09:59” timers that reset on reload destroy trust and can breach consumer law.',
  fixGuide: {
    what: 'Use only truthful urgency: real low-stock counts from inventory, real sale end dates, and real shipping cut-off times. Remove countdown timers that are not tied to an actual deadline.',
    why: 'Honest urgency (“Only 3 left” from live inventory) nudges hesitant buyers. Fake timers are increasingly recognised by shoppers, flagged by review sites, and are considered deceptive by regulators in the EU, UK and US.',
    steps: [
      'Open Online Store → Themes → Customize → Products → Default product → Product information. If {{themeName}} has an “Inventory status” block, add it and set “Low inventory threshold” to 5–10 so it shows “Low stock: only 3 left” from real inventory.',
      'Remove any countdown timer app or block whose end time is not a real, fixed date. If you keep a timer for a sale, set a fixed end date/time in the app and let it disappear when it passes.',
      'If you ship same day, you may show a real cut-off (“Order within 2h 15m for dispatch today”) — only if it reflects your actual cut-off every day.',
      'Replace “X people are viewing this” widgets unless they use real analytics; most do not.',
      'Check Settings → Policies → Terms of service and your discount wording so sale claims match actual prices.',
    ],
    freeOption: 'The theme’s Inventory status block tied to real stock levels.',
    appOption:
      'A countdown timer app (category: urgency) only for sales with a fixed end date; configure it to hide after the deadline.',
    measure:
      'Conversion rate on products showing low-stock messages vs. not, and no increase in complaints/refunds citing misleading offers.',
  },
  evaluate(ctx) {
    const page = ctx.page('product', 'mobile') ?? ctx.page('product', 'desktop');
    if (!page) return result.notDetectable('The product page could not be captured.');

    const urgencyEls = page.elements.filter(
      (e) => e.visible && e.text.length <= 160 && URGENCY_RE.test(e.text),
    );
    const timerEls = page.elements.filter(
      (e) =>
        e.visible &&
        e.text.length <= 120 &&
        (COUNTDOWN_RE.test(e.text) ||
          e.classes.some((c) => /countdown|timer/i.test(c)) ||
          Object.keys(e.attrs).some((a) => /countdown|timer|deadline/i.test(a))),
    );
    const timerApps = ctx.appsIn('countdown_urgency');

    const evidence = [];
    for (const el of urgencyEls.slice(0, 2))
      evidence.push(page.evidenceFor(el, `Urgency message: “${el.text}”.`));

    // Timers: honest if a fixed end date is given, or the text mentions a specific dispatch cut-off; suspicious otherwise.
    let fakeTimer = false;
    for (const t of timerEls.slice(0, 2)) {
      const hasDate =
        /\b(\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{4}-\d{2}-\d{2}|midnight|tonight|today)\b/i.test(
          t.text,
        ) || Object.values(t.attrs).some((v) => /\d{4}-\d{2}-\d{2}|\d{10,13}/.test(v));
      const dispatchCutoff = /\b(dispatch|ship|order within|same[- ]day)\b/i.test(t.text);
      const evergreen =
        EVERGREEN_HINTS_RE.test(t.text) ||
        Object.entries(t.attrs).some(([k, v]) =>
          /evergreen|reset|cookie|random|minutes|duration/i.test(`${k}=${v}`),
        );
      if (evergreen || (!hasDate && !dispatchCutoff)) {
        fakeTimer = true;
        evidence.push(
          page.evidenceFor(
            t,
            `Countdown timer (“${t.text}”) has no fixed end date — likely resets per visit (fake urgency).`,
          ),
        );
      } else {
        evidence.push(page.evidenceFor(t, `Countdown with a concrete deadline: “${t.text}”.`));
      }
    }

    if (fakeTimer) {
      return result.fail(evidence, {
        summary: 'A countdown timer without a real deadline was found — a trust risk.',
        impact: 3,
      });
    }
    if (urgencyEls.length > 0 || timerEls.length > 0) {
      return result.pass(evidence, { summary: 'Honest urgency cues are present.' });
    }
    if (timerApps.length > 0) {
      return result.warning(
        [
          page.evidenceMissing(
            `A countdown/urgency app (${timerApps.map((a) => a.name).join(', ')}) is installed; make sure its timers use real deadlines.`,
          ),
        ],
        {
          summary: 'Urgency app installed; verify timers are honest.',
          confidence: 0.6,
        },
      );
    }
    return result.warning(
      [page.evidenceMissing('No stock or deadline urgency cues were found on the product page.')],
      {
        summary: 'No urgency cues (consider real low-stock messaging).',
        confidence: 0.8,
        impact: 2,
      },
    );
  },
});
