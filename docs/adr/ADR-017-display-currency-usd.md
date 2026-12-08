# ADR-017: Every amount is shown in US dollars

Status: accepted (2026-12-08). Requested by the owner: show every amount in US dollars, with no other currency sign.

## Context

StoreLens shows amounts from three sources:

- the merchant's store metrics (sessions, conversion rate, AOV and its currency), which drive the revenue estimates (ADR-015);
- Shopify snapshots, in the shop's own currency: store performance, audience price points, the admin subscriber list;
- billing: plan prices, payments and MRR, in the plan's currency.

Each amount used to be formatted in its own currency with that currency's sign (£, €, CA$ …), and the sample data (landing preview, demo report) was in pounds. Showing dollars means converting, which needs exchange rates, on a $0 budget with no new account and no new secret.

## Decision

1. **One formatter.** All money goes through `formatMoney` / `currencyFormatOptions` in `packages/shared/src/money.ts`. US dollars show as `$`; no other code formats currency.
2. **Other currencies are converted for display** with the European Central Bank's daily euro reference rates (`https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`): free, keyless, about 30 currencies, updated around 16:00 CET on working days. `apps/web/src/lib/fx.ts` fetches the feed on the server, only when an amount needs it, with a 3-second timeout, and Next.js caches it for 6 hours. The request carries no user or store data.
3. **Dollar pegs need no feed:** AED at 3.6725 and SAR at 3.75 per US dollar.
4. **A converted amount says so:** "$80.00 AOV (≈ converted from GBP 64.00)", with the note "≈ converted from GBP at the European Central Bank reference rate of Dec 7, 2026". The note cites the ECB as the source and states that its rates were used to convert, as the ECB's reuse terms require. The ECB publishes these rates for information only and discourages using them for transactions; here they only change how an amount is displayed.
5. **No rate, no guess.** When the feed fails or does not cover a currency (PKR, for example), the amount keeps its exact value and shows its ISO code ("PKR 12,500"), never another currency's sign.
6. **Never converted:**
   - billing: plan prices, payments and MRR are what a customer is charged, so a price in another currency shows its ISO code ("EUR 490");
   - stored data: metrics and snapshots stay in their own currency and are converted when a page is rendered, so the metrics form keeps the merchant's own figures;
   - text quoted from a store (check evidence, the store's own free-shipping threshold in fix steps), which has to match what the store shows.
7. Sample data (landing preview, dashboard samples, demo report) and the example amounts in advice text are in US dollars.

## Consequences

- One new outbound dependency, free and without an account. If it is unreachable, amounts show their ISO code and nothing else changes.
- Reference rates are not the rates a bank or Shopify applies. Converted amounts are approximate and marked "≈"; revenue estimates were already ranges (ADR-015).
- Currencies the ECB does not publish (PKR, one of the metrics form's options) show their ISO code. Covering them needs another rate source, which would be a new decision.
- Real analytics (Phase 2: GA4, Shopify, WooCommerce) must convert through `lib/fx.ts` too; `lib/analytics.ts` says so where the provider plugs in.
