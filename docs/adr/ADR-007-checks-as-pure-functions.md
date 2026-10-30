# ADR-007: Checks are pure functions over serialized page captures

Status: accepted (2026-10-30)

## Context

Checks need DOM structure and layout (above the fold, sticky elements, tap target size) and must be unit-tested with fixture HTML; the pipeline integration test must run without network.

## Decision

- A single in-browser extractor script (`packages/checks/src/extractor`, owned by the checks package so the fixture harness and the worker run the identical code) runs via Playwright on each captured page and produces a `DomSnapshot`: serialized HTML, viewport, interesting elements with bounding boxes / visibility / sticky-ness / text / attributes / generated selectors, script hostnames, JSON-LD, meta tags, Shopify globals. It tags kept elements with `data-sl-idx` so cheerio queries over the HTML can be joined back to element geometry.
- `PageCapture` = `DomSnapshot` + screenshots refs + console errors + resource weight. `CheckContext` = all page captures + platform info + PSI results.
- Every check in `packages/checks` is `evaluate(ctx) => CheckResult` with no I/O. Checks never see Playwright.
- Fixture tests run the real extractor in headless Chromium over `page.setContent(html)` so geometry-based checks are tested truthfully without network.

## Consequences

- Adding a check is one file plus fixtures.
- The extractor is the only code that must be kept in sync with browser behavior; it has its own unit tests.
