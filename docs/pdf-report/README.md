# eCommerce Store Intelligence Report (PDF)

The downloadable report is the print page `/r/<shareToken>/print`, rendered to A4 by the worker's
PDF job (`apps/worker/src/jobs/pdf.ts`) with Playwright `page.pdf()`. The same page is what a
browser's "Save as PDF" produces.

All images in this folder are renders of the synthetic e2e fixture store (`fixture-store.com`,
served locally) and of local test clones of it. None show a real store or customer data.

## Where things live

| Part                                        | File                                                     |
| ------------------------------------------- | -------------------------------------------------------- |
| Presentation model (pure, tested)           | `apps/web/src/lib/print-report.ts`                       |
| Page sections                               | `apps/web/src/components/report/print/print-report.tsx`  |
| Finding entry and tables                    | `apps/web/src/components/report/print/print-finding.tsx` |
| Charts (HTML and CSS, no chart library)     | `apps/web/src/components/report/print/print-charts.tsx`  |
| Page size, margins, running header, styling | `apps/web/src/components/report/print/print-report.css`  |
| Tests                                       | `apps/web/test/print-report.test.ts`                     |

The template only presents what the audit stored. It does not recompute or adjust scores,
outcomes, priorities or benchmarks. When it needs a figure the audit does not store (the share of
the score weighting that was actually scored, how many checks were verified), it derives it from
the stored category scores and says how.

## Design system

- **Type:** Inter (already loaded by the app), one family. Cover title 44px; section titles 28px;
  block titles 16px; body 12.5px; labels and notes 10.5–11.5px. Numbers use tabular figures.
- **Colour:** ink `#0b0c0e`, graphite `#474c55`, slate `#767c86`, rules `#dde0e4`, wash
  `#f3f4f2`. Outcomes only: met `#417a00`, not met `#8c1f13`, partly met `#eba58f`. Priority chips:
  critical `#8c1f13`, high `#c2442b`, medium and low as outlines. Not verified is a grey hatch, never a
  colour that reads as a result.
- **Layout:** a 36mm label rail on the left and content on the right, on every page. Rules
  separate blocks; there are no cards, shadows or gradients.
- **Pages:** A4 with 22/18/20/18mm margins from CSS `@page`. Every page after the cover has the
  report title and store domain at the top and "StoreLens" and "Page n of N" at the bottom. Each
  numbered section starts on a new page; headings are kept with what follows.
- **Status language:** Met, Partly met, Not met, Not verified. Evidence is Observed, Likely
  (please verify) or Not available. Audience and market statements are labelled as hypotheses.
  Benchmarks are reference points with their source, never forecasts.

## Sections

1. Cover: store, address, platform, market (marked when inferred), date, the stored overall score,
   how much of the audit could be verified, and a one-square-per-check ledger.
2. Executive summary: outcome counts, top problems with how each is known, what is working and the
   areas holding the most critical and high problems.
3. Scores and coverage: the scoring method, area scores with weights and verified counts,
   discipline readings (with why they do not average to the overall score), outcome and priority
   charts, and coverage by area.
4. Findings: legend, the entered page (if any), then What is working, High priority, Low priority
   and Warnings. Every finding shows priority, outcome, evidence basis, confidence, area, page,
   evidence (notes, measurements, quotes, screenshots), why it matters, the recommended action and
   its business relevance.
5. Evidence: pages captured, measurement readiness, tracking tags, analytics and search signals,
   and every check that could not be verified with its reason.
6. Audience and market hypotheses (plans with those features, when captures are still stored).
7. Roadmap: immediate, short-term and longer-term changes in priority order, with no dates or
   durations, and how to confirm each worked.
8. About this report: how the audit was made, score weights, limits, and the online version.

Free reports keep the whole-audit totals (checks met, problems found, checks not verified) and say
which parts are only in the full report.

## Before and after

|                                 |                                                      |
| ------------------------------- | ---------------------------------------------------- |
| Cover                           | ![Cover before and after](cover.jpg)                 |
| Executive summary               | ![Summary before and after](summary.jpg)             |
| Scores and coverage             | ![Scores](scores.jpg)                                |
| Findings                        | ![Findings before and after](findings.jpg)           |
| Evidence                        | ![Evidence before and after](evidence.jpg)           |
| Roadmap and about               | ![Roadmap and about](roadmap.jpg)                    |
| Stress tests                    | ![Long URL, long titles and a free report](edge.jpg) |
| Whole report, before (35 pages) | ![Before overview](overview-before.jpg)              |
| Whole report, after (30 pages)  | ![After overview](overview-after.jpg)                |
