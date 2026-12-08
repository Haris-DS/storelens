# ADR-012: All store-facing HTTP goes through the audit browser

Status: accepted (2026-10-30)

## Context

The pipeline originally fetched the homepage, `/products.json`, `/cart.js`, `robots.txt` and the discovery pages with a plain Node HTTP client (undici) and only used Playwright for page capture. The first run against real stores showed that Shopify's edge answers non-browser clients with HTTP 429 for storefront HTML and `/products.json` (the same requests return 200 from Chromium with the identical user agent). It fingerprints the TLS/HTTP client, not the UA string; curl and undici are both refused, and the behaviour is platform-wide, not per store. Every real Shopify audit therefore failed at platform detection — a defect the local fixture store could never reveal.

## Decision

- Every request to the audited store is made by the audit browser (`BrowserHttpClient`): HTML documents via navigation, JSON and text endpoints via same-origin `fetch()` inside a page of that origin. The browser is launched at the start of the audit (before platform detection) and reused for capture.
- The browser context's SSRF protections (private-host refusal, scheme filter, DNS pinning, resource blocking) apply unchanged to these requests because they are ordinary page traffic.
- The undici `SafeHttpClient` remains for non-store calls (PageSpeed Insights API).
- A bare 429/403 without storefront markup is classified as `BOT_PROTECTED` so the merchant gets an actionable message instead of a generic failure.
- The default crawler user agent is a current Chrome UA with the `StoreLensBot/1.0 (+<app>/bot)` token appended — the same shape the browser contexts use — so our identification stays explicit (PRD §8) without tripping generic bot heuristics.

## Consequences

- Platform detection costs one browser navigation (~1–2 s) instead of an HTTP round trip; audits still complete well inside the 3-minute budget (38 s on the Dawn demo store).
- Detection works from the rendered DOM, which also exposes `window.Shopify` reliably.
- Tests cover the client against the local fixture store; only a real-store run can validate the fingerprinting assumption, so the acceptance run (PRD §6) remains the gate for this behaviour.

## Amendment (2026-12): every browser connection goes through the guard proxy

Playwright's route handler sees only the first URL of a redirect chain, and Chromium resolved hostnames itself, so redirect hops and Chromium's own DNS lookups were outside the SSRF check (`apps/worker/test/integration/browser-ssrf.test.ts` covers this). The audit browser now sends all traffic through a local forward proxy (`apps/worker/src/browser/guard-proxy.ts`): it resolves each host with the audit's `DnsGuard`, connects only to the vetted addresses, refuses everything else, and also covers loopback (`--proxy-bypass-list=<-loopback>`). The route filter stays as a first, faster layer. Fingerprinting is unaffected: HTTPS passes through as an opaque tunnel, so stores still see Chromium's own TLS and HTTP/2.
