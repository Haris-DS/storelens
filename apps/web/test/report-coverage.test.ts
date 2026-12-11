import { describe, expect, it } from 'vitest';
import { ALL_CHECKS, CheckContext } from '@storelens/checks';
import { buildLenses } from '@storelens/analytics';
import { PsiBundleSchema, type PsiResult } from '@storelens/shared';
import { buildReportData, type AuditRowLike, type FindingRowLike } from '@/lib/report-data';
import {
  explainSpeedChecks,
  PSI_MISSING_SUMMARY,
  readCoverage,
  speedCheckReason,
} from '@/lib/report-coverage';

// Step lists as the worker writes them (apps/worker/src/pipeline/run-audit.ts).
const step = (key: string, status: string, message?: string) => ({
  key,
  label: key,
  status,
  ...(message ? { message } : {}),
});

/** The reference production audit's recorded steps (synthetic copy; no store data). */
const REFERENCE_STEPS = [
  step('validate_url', 'done'),
  step('detect_platform', 'done', 'Shopify'),
  step('discover_pages', 'done', 'collection, product, cart'),
  step('capture', 'done', '6 page views, 1 skipped'),
  step('performance', 'skipped', 'PageSpeed Insights not configured'),
  step('run_checks', 'done', '55 checks evaluated'),
  step('llm_checks', 'done', '0/1 AI checks judged, 0 findings personalized, 0.00¢'),
  step('score', 'done', 'overall 41'),
  step('fix_guides', 'done', '44 evidence crops'),
  step('persist', 'done'),
];

const PSI_STEPS = [
  step('capture', 'done', '8 page views'),
  step('performance', 'done', 'PageSpeed Insights collected'),
];

const PSI_CHECK_IDS = [
  'global.cls',
  'global.image_delivery',
  'global.inp_mobile',
  'global.lcp_mobile',
  'global.main_thread_blocking',
  'global.render_blocking',
  'global.third_party_cost',
  'global.unused_javascript',
];

/** A stored PageSpeed run as the worker persists it (shape: PsiResultSchema). */
function storedRun(
  strategy: 'mobile' | 'desktop',
  url: string,
  lab: Partial<PsiResult['lab']> = {},
): PsiResult {
  return {
    strategy,
    url,
    finalUrl: url,
    fetchedAt: '2026-12-11T15:25:40.120Z',
    performanceScore: strategy === 'mobile' ? 38 : 71,
    lab: {
      lcpMs: 5200,
      cls: 0.12,
      tbtMs: 640,
      fcpMs: 2100,
      speedIndexMs: 6100,
      ttfbMs: 820,
      totalByteWeight: 9_400_000,
      thirdPartyCount: 51,
      thirdPartyBlockingMs: 410,
      renderBlockingMs: 900,
      unusedJsBytes: 1_200_000,
      imageSavingsBytes: 2_300_000,
      bootupMs: 2600,
      ...lab,
    },
    field:
      strategy === 'mobile'
        ? { lcpMs: 3400, cls: 0.08, inpMs: 260, overallCategory: 'AVERAGE', scope: 'origin' }
        : null,
  };
}

/** A realistic stored `Audit.psi`: home on both strategies, product on mobile only. */
const STORED_PSI = PsiBundleSchema.parse({
  home: {
    mobile: storedRun('mobile', 'https://reference-store.example/'),
    desktop: storedRun('desktop', 'https://reference-store.example/'),
  },
  product: {
    mobile: storedRun('mobile', 'https://reference-store.example/products/sample'),
    desktop: null,
  },
});

const NO_METRICS: PsiResult['lab'] = {
  lcpMs: null,
  cls: null,
  tbtMs: null,
  fcpMs: null,
  speedIndexMs: null,
  ttfbMs: null,
  totalByteWeight: null,
  thirdPartyCount: null,
  thirdPartyBlockingMs: null,
};

describe('readCoverage', () => {
  it('reads the reference audit: page views and the missing PageSpeed configuration', () => {
    const c = readCoverage({ steps: REFERENCE_STEPS, psi: null, speedScored: false });
    expect(c.pageViews).toEqual({
      captured: 6,
      skipped: 1,
      text: '6 page views captured · 1 page view skipped',
    });
    expect(c.speed).toEqual({
      gap: 'not_configured',
      text: 'Speed was not scored because StoreLens had no PageSpeed configuration when this audit ran.',
    });
  });

  it('says nothing about speed when PageSpeed data was collected', () => {
    const c = readCoverage({ steps: PSI_STEPS, psi: { home: {}, product: {} }, speedScored: true });
    expect(c.speed).toBeNull();
    expect(c.pageViews).toEqual({ captured: 8, skipped: 0, text: '8 page views captured' });
  });

  it('keeps the skipped performance step out of the page-view count', () => {
    const c = readCoverage({
      steps: [
        step('capture', 'done', '6 page views'),
        step('performance', 'skipped', 'PageSpeed Insights not configured'),
      ],
      psi: null,
      speedScored: false,
    });
    expect(c.pageViews).toEqual({ captured: 6, skipped: 0, text: '6 page views captured' });
  });

  it('uses the generic sentence for an older audit with no PageSpeed data and no reason', () => {
    const c = readCoverage({ steps: [], psi: null, speedScored: false });
    expect(c.speed).toEqual({
      gap: 'not_collected',
      text: 'PageSpeed data was not collected for this audit.',
    });
    // No capture record: no page-view totals are made up.
    expect(c.pageViews).toBeNull();
  });

  it('invents no totals from incomplete or unfamiliar capture records', () => {
    for (const steps of [
      null,
      'not json',
      [step('capture', 'done')],
      [step('capture', 'running', 'Capturing product page on desktop')],
      [step('capture', 'failed', '6 page views, 1 skipped')],
      [step('capture', 'done', 'Captured some pages')],
      [{ key: 'capture' }],
    ])
      expect(readCoverage({ steps, psi: undefined, speedScored: false }).pageViews).toBeNull();
  });

  it('claims nothing when the caller did not load the PageSpeed column (demo data)', () => {
    expect(readCoverage({ steps: undefined, psi: undefined, speedScored: false })).toEqual({
      pageViews: null,
      speed: null,
    });
  });

  it('names the recorded cause when PageSpeed Insights returned nothing', () => {
    const c = readCoverage({
      steps: [step('performance', 'skipped', 'PageSpeed Insights unavailable')],
      psi: null,
      speedScored: false,
    });
    expect(c.speed?.text).toBe(
      'Speed was not scored because PageSpeed Insights returned no data when this audit ran.',
    );
  });

  it('does not say "not scored" for an older audit whose stored scores include speed', () => {
    const c = readCoverage({ steps: REFERENCE_STEPS, psi: null, speedScored: true });
    expect(c.speed?.text).toBe(
      'The PageSpeed checks could not be verified because StoreLens had no PageSpeed configuration when this audit ran.',
    );
  });

  it('uses the singular for one page view', () => {
    const c = readCoverage({
      steps: [step('capture', 'done', '1 page views, 1 skipped')],
      psi: undefined,
      speedScored: false,
    });
    expect(c.pageViews?.text).toBe('1 page view captured · 1 page view skipped');
  });
});

describe('readCoverage with stored PageSpeed results', () => {
  it('trusts stored measurements over a stale "skipped" performance step', () => {
    for (const speedScored of [false, true]) {
      const c = readCoverage({ steps: REFERENCE_STEPS, psi: STORED_PSI, speedScored });
      expect(c.speed).toBeNull();
      // The capture record is unaffected.
      expect(c.pageViews?.text).toBe('6 page views captured · 1 page view skipped');
    }
  });

  it('counts one measured run even when the other runs are missing or unreadable', () => {
    const psi = {
      home: { mobile: { strategy: 'mobile', url: 'not a url' }, desktop: null },
      product: { mobile: null, desktop: storedRun('desktop', 'https://reference-store.example/p') },
    };
    expect(readCoverage({ steps: REFERENCE_STEPS, psi, speedScored: false }).speed).toBeNull();
  });

  it('keeps the recorded gap when the stored result holds no measurement', () => {
    const empty = {
      home: { mobile: null, desktop: null },
      product: { mobile: null, desktop: null },
    };
    const blank = {
      ...empty,
      home: {
        mobile: {
          ...storedRun('mobile', 'https://reference-store.example/'),
          performanceScore: null,
          lab: NO_METRICS,
          field: null,
        },
        desktop: null,
      },
    };
    const unreadable = { home: { mobile: { lcpMs: 5200 } }, product: 'n/a' };
    for (const psi of [empty, blank, unreadable, 'not json', 42])
      expect(readCoverage({ steps: REFERENCE_STEPS, psi, speedScored: false }).speed?.gap).toBe(
        'not_configured',
      );
  });

  it('keeps the existing answers for null and unloaded PageSpeed data', () => {
    expect(readCoverage({ steps: [], psi: null, speedScored: false }).speed?.gap).toBe(
      'not_collected',
    );
    expect(readCoverage({ steps: [], psi: undefined, speedScored: false }).speed).toBeNull();
    expect(readCoverage({ steps: PSI_STEPS, psi: STORED_PSI, speedScored: true }).speed).toBeNull();
  });
});

describe('readCoverage with mixed step records', () => {
  it('keeps the capture count and the PageSpeed reason when unrelated steps are malformed', () => {
    const steps = [
      42,
      null,
      'validate_url',
      { key: 'validate_url' },
      { key: 'detect_platform', status: 7 },
      { key: 'discover_pages', status: 'done', message: ['collection'] },
      step('capture', 'done', '6 page views, 1 skipped'),
      step('performance', 'skipped', 'PageSpeed Insights not configured'),
      { key: 'persist', status: 'done', message: null },
    ];
    expect(readCoverage({ steps, psi: null, speedScored: false })).toEqual({
      pageViews: { captured: 6, skipped: 1, text: '6 page views captured · 1 page view skipped' },
      speed: {
        gap: 'not_configured',
        text: 'Speed was not scored because StoreLens had no PageSpeed configuration when this audit ran.',
      },
    });
  });

  it('drops only the malformed step itself', () => {
    const steps = [
      { key: 'capture', status: 'done', message: 6 },
      step('performance', 'skipped', 'PageSpeed Insights not configured'),
    ];
    const c = readCoverage({ steps, psi: null, speedScored: false });
    expect(c.pageViews).toBeNull();
    expect(c.speed?.gap).toBe('not_configured');
  });
});

describe('explainSpeedChecks', () => {
  const nd = (summary: string | null) => ({ status: 'not_detectable', summary });

  it('rewords only the generic "no PageSpeed data" findings', () => {
    const speed = { gap: 'not_configured' as const, text: '' };
    const other = nd('PageSpeed Insights returned no LCP value.');
    const failing = { status: 'fail', summary: PSI_MISSING_SUMMARY };
    const out = explainSpeedChecks([nd(PSI_MISSING_SUMMARY), other, failing, nd(null)], speed);
    expect(out[0]).toEqual({
      status: 'not_detectable',
      summary:
        'StoreLens had no PageSpeed configuration when this audit ran, so this check could not be verified.',
    });
    expect(out.slice(1)).toEqual([other, failing, nd(null)]);
  });

  it('leaves findings untouched when the audit has PageSpeed data', () => {
    const findings = [nd(PSI_MISSING_SUMMARY)];
    expect(explainSpeedChecks(findings, null)).toBe(findings);
  });

  it('gives each gap its own reason', () => {
    expect(speedCheckReason('unavailable')).toBe(
      'PageSpeed Insights returned no data when this audit ran, so this check could not be verified.',
    );
    expect(speedCheckReason('not_collected')).toBe(
      'PageSpeed data was not collected for this audit, so this check could not be verified.',
    );
  });

  it('matches what the PageSpeed checks store when there is no PageSpeed data', () => {
    const ctx = new CheckContext({
      store: { url: 'https://store.example', domain: 'store.example', hostname: 'store.example' },
      platform: {
        platform: 'shopify',
        confidence: 1,
        signals: [],
        detectedApps: [],
        passwordProtected: false,
        botProtected: false,
      },
      pages: [],
      psi: null,
      vars: { themeName: 'Dawn', storeName: 'Store', currency: 'USD' },
    });
    const missing = ALL_CHECKS.filter((c) => c.evaluate)
      .map((c) => {
        try {
          return { id: c.id, res: c.evaluate?.(ctx) };
        } catch {
          return { id: c.id, res: null };
        }
      })
      .filter((r) => r.res?.summary === PSI_MISSING_SUMMARY)
      .map((r) => r.id)
      .sort();
    expect(missing).toEqual(PSI_CHECK_IDS);
  });
});

// ---------------------------------------------------------------------------------------------
// Through the shared report data (web report, share link and PDF all render from it)

const cat = (
  score: number | null,
  passed: number,
  failed: number,
  warning: number,
  notDetectable: number,
) => ({
  score,
  passed,
  failed,
  warning,
  notDetectable,
  total: passed + failed + warning + notDetectable,
});

/** The reference audit's stored area scores (verified read-only on 2026-12-11). */
const REFERENCE_SCORES = {
  aov_levers: cat(29, 1, 4, 3, 0),
  cart_checkout: cat(27, 1, 2, 1, 1),
  measurement: cat(100, 3, 0, 0, 0),
  mobile_ux: cat(57, 3, 2, 1, 0),
  navigation_discovery: cat(42, 3, 4, 0, 0),
  product_page: cat(37, 2, 4, 2, 0),
  speed: cat(null, 0, 1, 0, 8),
  trust: cat(59, 3, 2, 3, 2),
};

function finding(id: string, overrides: Partial<FindingRowLike>): FindingRowLike {
  return {
    id,
    checkId: id,
    category: 'speed',
    pageType: 'home',
    device: 'mobile',
    status: 'not_detectable',
    impact: 3,
    effort: 3,
    confidence: 0,
    priorityScore: 0,
    title: id,
    summary: PSI_MISSING_SUMMARY,
    whyItMatters: 'why',
    personalizedTitle: null,
    personalizedWhy: null,
    evidence: [],
    fixGuide: { what: 'w', why: 'y', steps: ['s'], freeOption: 'f', appOption: 'a', measure: 'm' },
    isAov: false,
    ...overrides,
  };
}

const reference: AuditRowLike = {
  id: 'ref',
  status: 'done',
  createdAt: new Date('2026-12-11T15:24:15Z'),
  finishedAt: new Date('2026-12-11T15:27:47Z'),
  overallScore: 41,
  isLimited: false,
  shareToken: 'tok',
  pdfStatus: 'ready',
  pdfUrl: null,
  userId: 'u1',
  categoryScores: REFERENCE_SCORES,
  steps: REFERENCE_STEPS,
  psi: null,
  store: {
    id: 's1',
    url: 'https://reference-store.example',
    domain: 'reference-store.example',
    platform: 'shopify',
    themeName: 'Debut',
  },
  findings: [
    ...PSI_CHECK_IDS.map((id) => finding(id, {})),
    finding('global.page_weight', {
      status: 'fail',
      confidence: 0.9,
      priorityScore: 1.2,
      summary: 'The product page loads 16.0 MB on mobile.',
    }),
    finding('pdp.shipping_info', {
      category: 'product_page',
      pageType: 'product',
      status: 'fail',
      confidence: 0.9,
      priorityScore: 2,
      summary: 'No shipping information near the buy button.',
    }),
  ],
};

describe('buildReportData coverage', () => {
  it('gives the reference audit one consistent explanation and keeps its scores', () => {
    const data = buildReportData(reference, 'owner');
    expect(data.coverage.pageViews?.text).toBe('6 page views captured · 1 page view skipped');
    expect(data.coverage.speed?.text).toBe(
      'Speed was not scored because StoreLens had no PageSpeed configuration when this audit ran.',
    );
    const psi = data.findings.filter((f) => PSI_CHECK_IDS.includes(f.checkId));
    expect(psi).toHaveLength(8);
    for (const f of psi) {
      expect(f.status).toBe('not_detectable');
      expect(f.summary).toBe(
        'StoreLens had no PageSpeed configuration when this audit ran, so this check could not be verified.',
      );
    }
    // Other findings keep their stored wording.
    expect(data.findings.find((f) => f.checkId === 'global.page_weight')?.summary).toBe(
      'The product page loads 16.0 MB on mobile.',
    );
    // Stored scores are shown as stored: overall 41, CRO 39, speed not scored.
    expect(data.audit.overallScore).toBe(41);
    expect(data.categoryScores).toEqual(REFERENCE_SCORES);
    const lenses = buildLenses(data.categoryScores, null);
    expect(lenses.find((l) => l.key === 'cro')?.score).toBe(39);
    expect(lenses.find((l) => l.key === 'performance')?.score).toBeNull();
    expect(data.counts).toEqual({ pass: 0, fail: 2, warning: 0, notDetectable: 8 });
  });

  it('shows the coverage summary to restricted viewers too', () => {
    const data = buildReportData(reference, 'creator');
    expect(data.gated).toBe(true);
    expect(data.coverage.pageViews?.skipped).toBe(1);
    expect(data.coverage.speed?.gap).toBe('not_configured');
  });

  it('leaves a successful PageSpeed run as it was', () => {
    const lcp = finding('global.lcp_mobile', {
      status: 'pass',
      confidence: 1,
      summary: 'Mobile LCP is 2.1s (lab).',
    });
    const data = buildReportData(
      {
        ...reference,
        steps: PSI_STEPS,
        psi: { home: { mobile: {}, desktop: {} }, product: { mobile: null, desktop: null } },
        categoryScores: { ...REFERENCE_SCORES, speed: cat(75, 6, 2, 1, 0) },
        findings: [lcp],
      },
      'owner',
    );
    expect(data.coverage.speed).toBeNull();
    expect(data.coverage.pageViews?.text).toBe('8 page views captured');
    expect(data.findings[0]?.summary).toBe('Mobile LCP is 2.1s (lab).');
  });

  it('leaves the PageSpeed checks alone when real measurements were stored', () => {
    const data = buildReportData({ ...reference, psi: STORED_PSI }, 'owner');
    expect(data.coverage.speed).toBeNull();
    expect(data.coverage.pageViews?.text).toBe('6 page views captured · 1 page view skipped');
    for (const f of data.findings.filter((f) => PSI_CHECK_IDS.includes(f.checkId)))
      expect(f.summary).toBe(PSI_MISSING_SUMMARY);
    expect(data.audit.overallScore).toBe(41);
    expect(buildLenses(data.categoryScores, null).find((l) => l.key === 'cro')?.score).toBe(39);
  });

  it('gives an older audit without recorded steps the generic wording and no page totals', () => {
    const data = buildReportData({ ...reference, steps: [] }, 'owner');
    expect(data.coverage.pageViews).toBeNull();
    expect(data.coverage.speed?.text).toBe('PageSpeed data was not collected for this audit.');
    expect(data.findings.find((f) => f.checkId === 'global.cls')?.summary).toBe(
      'PageSpeed data was not collected for this audit, so this check could not be verified.',
    );
  });

  it('claims nothing for rows without steps or PageSpeed columns (demo)', () => {
    const { steps: _s, psi: _p, ...demo } = reference;
    const data = buildReportData(demo, 'share');
    expect(data.coverage).toEqual({ pageViews: null, speed: null });
    expect(data.findings.find((f) => f.checkId === 'global.cls')?.summary).toBe(
      PSI_MISSING_SUMMARY,
    );
  });
});
