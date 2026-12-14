import { CHECK_CATEGORIES, type CategoryScore } from '@storelens/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PrintReport } from '@/components/report/print/print-report';
import {
  benchmarkText,
  buildPrintModel,
  categoryName,
  categoryRows,
  cssString,
  evidenceBasis,
  formatReportDate,
  groupFindings,
  ledgerRows,
  measurementText,
  overallCoverage,
  REPORT_TITLE,
  roadmapHorizons,
  severityMatrix,
} from '@/lib/print-report';
import {
  buildReportData,
  type AuditRowLike,
  type FindingRowLike,
  type ReportData,
} from '@/lib/report-data';
import { buildIssueItems } from '@/lib/report-model';

// Synthetic test data only (reserved example.com hosts); no real store or audit.

function finding(i: number, overrides: Partial<FindingRowLike> = {}): FindingRowLike {
  return {
    id: `f${i}`,
    checkId: `pdp.check_${i}`,
    category: 'product_page',
    pageType: 'product',
    device: 'mobile',
    status: 'fail',
    impact: 4,
    effort: 2,
    confidence: 1,
    priorityScore: 2 - i * 0.1,
    title: `Check ${i}`,
    summary: `Summary ${i}`,
    whyItMatters: `Why ${i} matters`,
    personalizedTitle: null,
    personalizedWhy: null,
    evidence: [
      {
        kind: 'note',
        pageType: 'product',
        pageUrl: 'https://store.example/products/p',
        note: `Evidence note ${i}.`,
      },
    ],
    fixGuide: {
      what: `Do thing ${i}`,
      why: 'y',
      steps: ['s1'],
      freeOption: 'f',
      appOption: 'a',
      measure: 'm',
    },
    isAov: false,
    ...overrides,
  };
}

function score(s: Partial<CategoryScore>): CategoryScore {
  return { score: null, passed: 0, failed: 0, warning: 0, notDetectable: 0, total: 0, ...s };
}

/** Stored category scores: speed unscored (one verified check), measurement reported only. */
const categoryScores = Object.fromEntries(CHECK_CATEGORIES.map((c) => [c, score({})])) as Record<
  (typeof CHECK_CATEGORIES)[number],
  CategoryScore
>;
Object.assign(categoryScores, {
  product_page: score({ score: 55, passed: 1, failed: 3, warning: 1, total: 5 }),
  aov_levers: score({ score: 40, failed: 1, total: 1 }),
  speed: score({ score: null, passed: 1, notDetectable: 8, total: 9 }),
  measurement: score({ score: 30, failed: 1, total: 1 }),
});

const findings: FindingRowLike[] = [
  finding(1), // critical: fail, impact 4, confidence 1
  finding(2, { impact: 3, effort: 4 }), // medium
  finding(3, { status: 'warning', effort: 1 }),
  finding(4, { confidence: 0.5, impact: 4 }), // inferred → not P0/P1
  finding(5, { status: 'pass', priorityScore: 0 }),
  finding(6, {
    status: 'not_detectable',
    priorityScore: 0,
    category: 'speed',
    evidence: [
      {
        kind: 'note',
        pageType: 'home',
        pageUrl: 'https://store.example/',
        note: 'PageSpeed Insights data was not available for this audit.',
      },
    ],
  }),
  finding(7, { category: 'aov_levers', isAov: true, priorityScore: 1.9 }),
  finding(8, { category: 'measurement', pageType: 'home', priorityScore: 1.8 }),
];

function audit(overrides: Partial<AuditRowLike> = {}): AuditRowLike {
  return {
    id: 'a1',
    status: 'done',
    createdAt: new Date('2026-10-30T00:00:00Z'),
    finishedAt: new Date('2026-10-30T23:59:00Z'),
    overallScore: 52,
    isLimited: false,
    shareToken: 'tok',
    pdfStatus: null,
    pdfUrl: null,
    userId: null,
    categoryScores,
    store: {
      id: 'st1',
      url: 'https://store.example',
      domain: 'store.example',
      platform: 'shopify',
      themeName: 'Dawn',
    },
    findings,
    ...overrides,
  };
}

function render(data: ReportData): string {
  return renderToStaticMarkup(
    createElement(PrintReport, {
      data,
      insights: null,
      shareUrl: 'https://app.example/r/tok',
      logoSrc: null,
    }),
  );
}

describe('print model: findings', () => {
  const data = buildReportData(audit(), 'share');
  const groups = groupFindings(buildIssueItems(data.findings));
  const ids = (key: string) => groups.find((g) => g.key === key)!.items.map((i) => i.finding.id);

  it('groups by outcome and priority, in reading order', () => {
    expect(groups.map((g) => g.key)).toEqual(['working', 'high', 'low', 'warnings']);
    expect(ids('working')).toEqual(['f5']);
    expect(ids('high')).toEqual(['f1', 'f7', 'f8']);
    expect(ids('low').sort()).toEqual(['f2', 'f4']);
    expect(ids('warnings')).toEqual(['f3']);
  });

  it('never puts an unverified check in any group', () => {
    const all = groups.flatMap((g) => g.items.map((i) => i.finding.status));
    expect(all).not.toContain('not_detectable');
    expect(groups.flatMap((g) => g.items)).toHaveLength(data.findings.length - 1);
  });

  it('labels how each finding is known', () => {
    expect(evidenceBasis({ status: 'fail', confidence: 1 })).toBe('observed');
    expect(evidenceBasis({ status: 'fail', confidence: 0.5 })).toBe('likely');
    expect(evidenceBasis({ status: 'not_detectable', confidence: 1 })).toBe('unavailable');
  });

  it('counts problems per priority from the findings, split by outcome', () => {
    const matrix = severityMatrix(buildIssueItems(data.findings));
    const total = matrix.reduce((n, m) => n + m.notMet + m.partly, 0);
    expect(total).toBe(6); // 5 fails + 1 warning; the pass and the unverified check are not problems
    expect(matrix.map((m) => m.severity)).toEqual(['critical', 'high', 'medium', 'low']);
  });
});

describe('print model: scores', () => {
  const data = buildReportData(audit(), 'share');
  const rows = categoryRows(data.categoryScores, data.findings);

  it('shows the stored overall score unchanged', () => {
    expect(buildPrintModel(data, null).score.overall).toBe(52);
    expect(
      buildPrintModel(buildReportData(audit({ overallScore: null }), 'share'), null).score,
    ).toEqual({ overall: null, band: 'Not enough data' });
  });

  it('discloses which weighted areas the overall score rests on', () => {
    const coverage = overallCoverage(rows);
    // Only product page (25), AOV (10) of the weighted 100 are scored; measurement weighs 0.
    expect(coverage.weightCovered).toBeCloseTo(0.35, 5);
    expect(coverage.excluded).toContain('Speed');
    expect(coverage.excluded).not.toContain('Measurement & testing');
  });

  it('keeps unverified checks visible as their own cells, after the outcomes', () => {
    const speed = ledgerRows(rows).find((r) => r.key === 'speed')!;
    expect(speed.cells).toEqual(['pass', ...Array(8).fill('not_detectable')]);
    const pdp = ledgerRows(rows).find((r) => r.key === 'product_page')!;
    expect(pdp.cells).toEqual(['fail', 'fail', 'fail', 'warning', 'pass']);
    expect(ledgerRows(rows).some((r) => r.cells.length === 0)).toBe(false);
  });

  it('reports verified share per area and never treats a missing score as zero', () => {
    const speed = rows.find((r) => r.key === 'speed')!;
    expect(speed.score).toBeNull();
    expect(speed.verifiedShare).toBeCloseTo(1 / 9, 5);
    expect(rows.find((r) => r.key === 'trust')!.verifiedShare).toBeNull();
  });

  it('keeps acronyms in sentence-case area names', () => {
    expect(categoryName('mobile_ux')).toBe('Mobile UX');
    expect(categoryName('aov_levers')).toBe('AOV levers');
    expect(categoryName('product_page')).toBe('Product page');
  });
});

describe('print model: restricted reports', () => {
  const data = buildReportData(audit(), 'creator');
  const model = buildPrintModel(data, null);

  it('keeps whole-audit totals when only the top findings are shown', () => {
    expect(model.restricted).toBe(true);
    expect(model.problems.shown).toBe(3);
    expect(model.problems.total).toBe(6);
    expect(model.problems.hidden).toBe(3);
    expect(model.distribution).toMatchObject({ met: 1, notMet: 5, partly: 1, notVerified: 1 });
  });

  it('locks the analytics and search readings', () => {
    const locked = model.lenses.filter((l) => l.locked).map((l) => l.key);
    expect(locked.sort()).toEqual(['analytics', 'seo']);
  });

  it('shows every problem to share-link viewers', () => {
    const full = buildPrintModel(buildReportData(audit(), 'share'), null);
    expect(full.problems).toEqual({ total: 6, shown: 6, hidden: 0 });
  });
});

describe('print model: text helpers', () => {
  it('formats measurements with their target', () => {
    expect(measurementText({ name: 'Page weight', value: 16.25, unit: ' MB', threshold: 5 })).toBe(
      'Page weight: 16.25 MB (target < 5 MB)',
    );
    expect(measurementText({ name: 'Requests', value: 1200 })).toBe('Requests: 1,200');
  });

  it('words benchmarks as reference points, or says there is none', () => {
    expect(benchmarkText({ uplift: null })).toBeNull();
    const b = benchmarkText({
      uplift: {
        metric: 'conversion_rate',
        low: 0.02,
        high: 0.05,
        source: { note: 'Synthetic source', url: 'https://example.com/study' },
      },
    } as never);
    expect(b?.text).toContain('A reference point, not a forecast for this store.');
    expect(b?.source).toBe('Synthetic source');
  });

  it('escapes values placed in CSS strings', () => {
    expect(cssString('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(cssString('x\ny')).toBe('"x y"');
    expect(cssString('</style>')).not.toContain('<');
  });

  it('dates the report in UTC', () => {
    expect(formatReportDate(new Date('2026-10-30T23:59:00Z'))).toBe('October 30, 2026');
  });

  it('builds a roadmap without dates or durations', () => {
    const model = buildPrintModel(buildReportData(audit(), 'share'), null);
    const horizons = roadmapHorizons(model.strategy);
    expect(horizons.map((h) => h.title)).toEqual([
      'Immediate actions',
      'Short-term improvements',
      'Longer-term opportunities',
    ]);
    const copy = horizons.map((h) => `${h.title} ${h.intro}`).join(' ');
    expect(copy).not.toMatch(/\d+\s*(hour|day|week|month)s?/i);
    const planned = horizons.flatMap((h) => h.items.map((o) => o.finding.id));
    expect(new Set(planned).size).toBe(planned.length);
  });
});

describe('PrintReport rendering', () => {
  it('renders the full report with its ready marker and every section', () => {
    const html = render(buildReportData(audit(), 'share'));
    expect(html).toContain('data-report-ready="true"');
    expect(html).toContain(`<h1 class="pr-pack-title">${REPORT_TITLE.replace('&', '&amp;')}</h1>`);
    for (const section of [
      'Executive summary',
      'Scores and coverage',
      'Findings',
      'Evidence',
      'Roadmap',
      'About this report',
    ]) {
      expect(html).toContain(`>${section}</h2>`);
    }
    expect(html).toContain('Do thing 1'); // recommended action
    expect(html).toContain('PageSpeed Insights data was not available'); // not-verified reason
    expect(html).not.toMatch(/undefined|NaN|\bnull\b/);
  });

  it('says plainly when there is no overall score', () => {
    const html = render(buildReportData(audit({ overallScore: null }), 'share'));
    expect(html).toContain('Not scored');
    expect(html).not.toContain('>—<small>/100');
  });

  it('notes when the page captures have expired instead of showing empty tables', () => {
    const html = render(buildReportData(audit(), 'share'));
    expect(html).toContain('no longer available');
  });

  it('never states free-report gaps as audit results', () => {
    const html = render(buildReportData(audit(), 'creator'));
    expect(html).toContain('This free report shows the 3 most urgent of the 6 problems');
    expect(html).toContain('1 check was met. The full report lists them.');
    expect(html).toContain('1 check could not be verified. The full report');
    expect(html).not.toContain('Every check could be verified');
    expect(html).not.toContain('>Roadmap</h2>');
  });

  it('wraps long titles and URLs instead of clipping them', () => {
    const long = `https://store.example/products/${'very-long-handle-'.repeat(12)}`;
    const html = render(
      buildReportData(
        audit({
          findings: [
            finding(1, {
              title: 'A deliberately long synthetic title '.repeat(4).trim(),
              evidence: [{ kind: 'note', pageType: 'product', pageUrl: long, note: 'n' }],
            }),
          ],
        }),
        'share',
      ),
    );
    expect(html).toContain(long);
    expect(html).toContain('A deliberately long synthetic title');
  });
});
