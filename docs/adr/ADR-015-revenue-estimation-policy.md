# ADR-015: Revenue estimation policy

Status: accepted (2026-10-31). Phase 2, feature B1 (docs/plans/phase-2.md).

## Context

Merchants ask what a finding is worth. PRD §0 forbids invented numbers and PRD §6 (Phase 2) asks for "revenue-impact estimates per finding (ranges + assumptions shown)". Until the Shopify app supplies real sessions, conversion rate and AOV (Release 2.1), the only honest inputs are the merchant's own numbers plus published research.

## Decision

1. **Inputs come from the merchant** (`StoreMetrics`: monthly sessions, conversion rate, AOV, currency) or, later, from Shopify. No inputs → no numbers anywhere; the report asks for them instead.
2. **Uplift ranges are sourced.** A check carries an `UpliftRange` only when a published study supports it (`packages/checks/src/lib/uplift.ts`). Each range records the study URL and a note stating the figure used and how the range was derived. Checks without a defensible source have no range and show "no estimate".
3. **Derivation is conservative and uniform.**
   - Speed (Deloitte/Google 2019: +8.4% retail conversions per 0.1 s faster on mobile): credit ¼–1 of one such step depending on how much of the gain the fix plausibly captures.
   - Abandonment reasons (Baymard 2025 shares of fixable abandonments; ~70% cart abandonment): relative conversion lift = `0.70 × share × recovery / 0.30` with recovery 5–15%.
   - Reviews (Spiegel 2017: +270% purchase likelihood with five reviews vs none): credit 2–15% depending on whether reviews are missing entirely or merely not surfaced.
   - AOV levers: no controlled public study we can cite yet → no range until Shopify order data (Release 2.1) replaces the need for one.
4. **Estimate = baseline × uplift**, where baseline = sessions × conversion rate × AOV. The result is stored only in the rendered report (`FindingView.revenue`, computed at request time from the current metrics), never persisted as fact. Totals are labelled a ceiling because fixes overlap.
5. **Everything is shown**: inputs, range, source, assumptions, and the sentence that estimates are not forecasts. Admins can override any range (`CheckDefinition.upliftOverride`), but an override still requires a source URL and note.
6. **Visibility**: estimates derive from the merchant's business data, so only the owner and admins see them; share links and the PDF omit them until an explicit opt-in exists.

## Consequences

- Only 11 of 41 checks carry a range today; the catalog lists every range with its source so the gap is visible and can be closed check by check as evidence is found.
- The policy lives in one file with a test that every range cites a documented source and stays ≤ 20% high end.
- When real store data arrives (Release 2.1), the same estimator runs with `source = shopify` and the assumptions text changes; nothing else moves.

## Amendment (2026-12-16): the merchant's own scenario for one experiment

The report's A/B test cards offer "Estimate this experiment": eligible monthly sessions, baseline purchase rate, target purchase rate and average order value give baseline orders, the change in orders and the incremental monthly revenue (`estimateExperiment` in `packages/shared/src/revenue.ts`).

- **It is not a finding estimate.** The target is the merchant's assumption and is labelled as one. No study range is suggested or filled in, and scenarios are never added to finding estimates or their total. The two stay in separate sections.
- **First orders only.** Later subscription renewals are never counted, and the form and the result say so.
- **Nothing is stored or shared.** It is worked out in the browser. Only the report's owner (on a plan with revenue estimates) and admins get the form; share links and PDFs never do.
- **Starting values** come from `StoreMetrics` when the viewer may see them: the purchase rate and order value, not the sessions (a test reaches only part of the store's traffic) and never a target.
- **Not for order-value tests.** A test measured by average order value shows a note instead, because a purchase-rate calculation would not describe it.
- Amounts follow ADR-017: US dollars when there is a rate, otherwise the exact amount with its ISO code.

The form that asks for store metrics says how many of the audit's open findings have a published study, instead of promising a range for every finding.
