import { ChevronDown } from 'lucide-react';
import { ALL_CHECKS } from '@storelens/checks';

const PAGE_CHECKS = ALL_CHECKS.filter((c) => c.meta.pageType === 'landing').length;
const STORE_CHECKS = ALL_CHECKS.length - PAGE_CHECKS;

/** Answers reflect how the product actually works today. */
const FAQ: Array<[string, string]> = [
  [
    'What does StoreLens actually check?',
    `A real browser visits your homepage, a collection, a product page and the cart on mobile and desktop. We run up to ${STORE_CHECKS} checks on conversion, trust, UX, speed, order value and tracking readiness (a few apply only to Shopify stores, and tracking readiness is reported but not scored), plus ${PAGE_CHECKS} page checks when you paste a specific page, which is reported first, read SEO and tracking signals from the pages, and measure Core Web Vitals with Google PageSpeed Insights.`,
  ],
  [
    'Do you need access to my Shopify admin?',
    'No. The audit only reads public pages, like a shopper would. Nothing is installed on your store.',
  ],
  [
    'Are the demographics real visitor data?',
    'No — and we say so in the report. Without your analytics we can only form evidence-based hypotheses (from your prices, products, copy, language and apps), each with a confidence level. Real visitor demographics require analytics access.',
  ],
  [
    'Will you tell me how much revenue I am losing?',
    'Only as an estimate, and only from metrics you enter yourself (sessions, conversion rate, order value) combined with published study ranges. We never present an estimate as a measured loss.',
  ],
  [
    'Does StoreLens change my theme or write code?',
    'No. StoreLens tells you what to fix, why it matters, where it is and how important it is. Implementation stays with you, your developer or your CRO specialist.',
  ],
  [
    'What if a check cannot be verified?',
    'It is marked “not verifiable” and left out of the score instead of being guessed. If too few checks in an area could be verified, that area gets no score at all. Findings we infer from indirect signals (for example, no app script found) are labelled “Likely — please verify” and count for less than what we observed directly.',
  ],
  [
    'How do I pay?',
    'Online card payments are coming soon. Until then, choosing a plan sends us a request and we activate it for you. You are never charged automatically.',
  ],
];

export function Faq() {
  return (
    <div>
      <div className="text-center">
        <span className="eyebrow">FAQ</span>
        <h2 className="font-heading mt-4 text-4xl sm:text-5xl">
          Questions, <span className="text-glow">answered</span>
        </h2>
      </div>
      <div className="mt-10 space-y-3">
        {FAQ.map(([q, a]) => (
          <details
            key={q}
            className="glass group rounded-2xl px-5 py-4 transition-colors open:border-primary/50 [&_summary::-webkit-details-marker]:hidden"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left font-medium">
              {q}
              <ChevronDown
                className="h-4 w-4 shrink-0 text-primary transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
