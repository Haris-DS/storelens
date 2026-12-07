import { defineCheck, result } from '../../define-check';
import { FREE_SHIPPING_RE, FREE_SHIPPING_THRESHOLD_RE } from '../../lib/text';
import { byPosition } from '../../lib/geometry';

/**
 * Unicode-aware word edges (see lib/text.ts): with `\b`, "£10 off" / "$10 off" could only match
 * right after a letter, so a bar reading "£10 off your first order" was missed.
 */
const OFFER_RE =
  /(?<![\p{L}\p{M}\p{N}_])(free (shipping|delivery|returns?|gift)|\d+%\s*off|save \d|sale|discount|code\s+[A-Z0-9]{3,}|use code|buy \d|bogo|new arrivals?|limited time|ends (soon|today|tonight)|get \$?\d|\$\d+ off|£\d+ off|€\d+ off|gift with purchase|bundle)(?![\p{L}\p{M}\p{N}_])/iu;

/** Announcement bars are at the very top; allow for a cookie banner above them. */
const MAX_TOP_PX = 160;

export default defineCheck({
  id: 'global.announcement_bar',
  category: 'trust',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 2,
  defaultEffort: 1,
  version: 1,
  title: 'Announcement bar communicates an offer or free-shipping threshold',
  whyItMatters:
    'The top bar is the first thing every visitor reads; a clear offer or shipping threshold lifts both conversion and average order value.',
  fixGuide: {
    what: 'Add an announcement bar at the top of every page with one concrete message: your free-shipping threshold, a current offer, or your guarantee.',
    why: 'A free-shipping threshold nudges shoppers to add one more item (higher AOV); a clear offer gives undecided visitors a reason to buy now.',
    steps: [
      'Open Online Store → Themes → Customize.',
      'In the left panel, find the “Announcement bar” section in the header group (in {{themeName}} it is above the Header). If it is missing, click “Add section” → Announcement bar.',
      'Add one announcement with a specific message, for example “Free shipping on orders over {{freeShippingThreshold|$75}}” or “Save 15% with code WELCOME15”.',
      'Optionally link the bar to the relevant collection or shipping policy page.',
      'Keep it to one or two short messages; auto-rotating bars with many slides are ignored.',
      'Save and check the bar on a phone: it must not take more than about 10% of the screen height.',
    ],
    freeOption: 'The built-in Announcement bar section in every Shopify theme — no app needed.',
    appOption:
      'An announcement / free-shipping bar app (category: promotion bar) can show a dynamic “You are $X away from free shipping” message that updates with the cart.',
    measure:
      'Compare AOV and conversion rate in Shopify Analytics for the 2 weeks before and after. If you add a discount code, track its usage under Discounts.',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile') ?? ctx.page('home', 'desktop');
    if (!page) return result.notDetectable('The homepage could not be captured.');

    // Candidates: elements near the top of the page with short text, or elements whose class/id says "announcement".
    const named = page.byClassOrId(
      /announcement|announcment|promo-?bar|top-?bar|notification-?bar|marquee|ticker|utility-?bar/i,
    );
    const topShort = page.elements.filter(
      (e) =>
        e.visible &&
        e.box.y <= MAX_TOP_PX &&
        e.box.h <= 80 &&
        e.text.length >= 8 &&
        e.text.length <= 160,
    );
    const candidates = [...named, ...topShort]
      .filter((e, i, arr) => arr.findIndex((x) => x.idx === e.idx) === i)
      .filter((e) => e.visible && e.box.y <= MAX_TOP_PX && e.text.length >= 4)
      .sort(byPosition);

    const header = page.header();
    const barLike = candidates.filter(
      (e) => !header || e.box.y + e.box.h <= header.box.y + 8 || named.some((n) => n.idx === e.idx),
    );

    if (barLike.length === 0) {
      return result.fail([
        page.evidenceMissing('No announcement bar was found at the top of the mobile homepage.', {
          x: 0,
          y: 0,
          w: page.viewport.width,
          h: Math.min(page.viewport.height, 240),
        }),
      ]);
    }

    const withOffer = barLike.find(
      (e) =>
        FREE_SHIPPING_THRESHOLD_RE.test(e.text) ||
        FREE_SHIPPING_RE.test(e.text) ||
        OFFER_RE.test(e.text),
    );
    if (withOffer) {
      const thresholdMatch = FREE_SHIPPING_THRESHOLD_RE.exec(withOffer.text);
      const vars = thresholdMatch ? { freeShippingThreshold: thresholdMatch[0] } : undefined;
      return result.pass(
        [
          page.evidenceFor(
            withOffer,
            `Announcement bar reads “${withOffer.text}”, which communicates a concrete offer.`,
          ),
        ],
        { summary: `Announcement bar: “${withOffer.text}”.`, vars },
      );
    }

    const bar = barLike[0];
    if (!bar) return result.notDetectable('Could not isolate the announcement bar element.');
    return result.warning(
      [
        page.evidenceFor(
          bar,
          `An announcement bar exists but its text (“${bar.text}”) does not state an offer, guarantee or free-shipping threshold.`,
        ),
      ],
      { summary: `Announcement bar exists but says “${bar.text}”.` },
    );
  },
});
