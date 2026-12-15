import { describe, expect, it } from 'vitest';
import {
  ALL_FEATURES,
  buildReportData,
  FREE_FINDINGS,
  type AuditRowLike,
  type FindingRowLike,
} from '@/lib/report-data';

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
    summary: null,
    whyItMatters: 'why',
    personalizedTitle: null,
    personalizedWhy: null,
    evidence: [
      { kind: 'note', pageType: 'product', pageUrl: 'https://s.example/p', note: 'Evidence note.' },
    ],
    fixGuide: { what: 'w', why: 'y', steps: ['s1'], freeOption: 'f', appOption: 'a', measure: 'm' },
    isAov: i % 2 === 0,
    ...overrides,
  };
}

const audit: AuditRowLike = {
  id: 'a1',
  status: 'done',
  createdAt: new Date('2026-10-30T00:00:00Z'),
  finishedAt: new Date('2026-10-30T00:02:00Z'),
  overallScore: 61,
  isLimited: false,
  shareToken: 'tok',
  pdfStatus: null,
  pdfUrl: null,
  userId: null,
  categoryScores: null,
  store: {
    id: 'st1',
    url: 'https://s.example',
    domain: 's.example',
    platform: 'shopify',
    themeName: 'Dawn',
  },
  findings: [
    finding(1),
    finding(2),
    finding(3, { status: 'warning', effort: 1 }),
    finding(4, { effort: 4 }),
    finding(5, { status: 'pass', priorityScore: 0 }),
    finding(6, { status: 'not_detectable', priorityScore: 0, evidence: [] }),
    finding(7, { category: 'aov_levers', isAov: true, effort: 2, priorityScore: 1.9 }),
  ],
};

describe('buildReportData', () => {
  it('shows only the top free findings to anonymous creators and hides the rest', () => {
    const data = buildReportData(audit, 'creator');
    expect(data.gated).toBe(true);
    expect(data.findings).toHaveLength(FREE_FINDINGS);
    expect(data.findings.every((f) => f.status === 'fail' || f.status === 'warning')).toBe(true);
    expect(data.findings.map((f) => f.id)).toEqual(['f1', 'f7', 'f2']); // by priority
    expect(data.hiddenCount).toBe(2); // 5 actionable − 3 shown
    expect(data.quickWins).toEqual([]);
    expect(data.counts).toEqual({ pass: 1, fail: 4, warning: 1, notDetectable: 1 });
  });

  it('gives owners and share-link viewers the full report with quick wins and AOV picks', () => {
    for (const viewer of ['owner', 'share', 'admin'] as const) {
      const data = buildReportData(audit, viewer);
      expect(data.gated).toBe(false);
      expect(data.findings).toHaveLength(7);
      expect(data.quickWins.map((f) => f.id)).toEqual(['f1', 'f7', 'f2', 'f3']); // effort ≤ 2, actionable
      expect(data.aovOpportunities.map((f) => f.id)).toEqual(['f7', 'f2', 'f4']);
      expect(data.byCategory.map((g) => g.category)).toEqual(['product_page', 'aov_levers']);
    }
  });

  it('adds revenue estimates only with metrics, a sourced range and an actionable status', () => {
    const uplift = {
      metric: 'conversion_rate',
      low: 0.05,
      high: 0.1,
      source: { url: 'https://example.org/study', note: 'Example study: +5–10%' },
    };
    const override = {
      ...uplift,
      low: 0.01,
      high: 0.02,
      source: { ...uplift.source, note: 'Admin override' },
    };
    const metrics = {
      monthlySessions: 50_000,
      conversionRate: 0.02,
      aov: 80,
      currency: 'USD',
      source: 'manual' as const,
      updatedAt: new Date('2026-10-31T00:00:00Z'),
    };
    const withMetrics: AuditRowLike = {
      ...audit,
      store: { ...audit.store, metrics },
      findings: [
        finding(1, { check: { uplift, upliftOverride: null } }),
        finding(2, { check: { uplift, upliftOverride: override } }),
        finding(3, { check: { uplift: null, upliftOverride: null } }),
        finding(4, { status: 'pass', check: { uplift, upliftOverride: null } }),
      ],
    };
    const data = buildReportData(withMetrics, 'owner', { storeOwner: true });
    const byId = Object.fromEntries(data.findings.map((f) => [f.id, f]));
    expect(byId.f1?.revenue).toMatchObject({
      lowMonthly: 4000,
      highMonthly: 8000,
      currency: 'USD',
    });
    expect(byId.f2?.revenue).toMatchObject({ lowMonthly: 800, highMonthly: 1600 }); // override wins
    expect(byId.f3?.revenue).toBeNull(); // no sourced range → no number
    expect(byId.f4?.revenue).toBeNull(); // passing checks never carry a number
    expect(data.revenue).toMatchObject({
      estimatedCount: 2,
      unestimatedCount: 1,
      total: { lowMonthly: 4800, highMonthly: 9600 },
    });
    expect(data.revenue?.top.map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(data.metrics?.monthlySessions).toBe(50_000);

    // Without metrics nothing is estimated and the summary is absent.
    const without = buildReportData({ ...withMetrics, store: audit.store }, 'owner', {
      storeOwner: true,
    });
    expect(without.findings.every((f) => f.revenue == null)).toBe(true);
    expect(without.revenue).toBeNull();
    // Anonymous creators and share-link viewers never see metrics or totals (business data).
    expect(buildReportData(withMetrics, 'creator').revenue).toBeNull();
    const shared = buildReportData(withMetrics, 'share');
    expect(shared.revenue).toBeNull();
    expect(shared.metrics).toBeNull();
    expect(shared.findings.every((f) => f.revenue == null)).toBe(true);
    // Owning an audit of the store is not owning the store: someone who audited a competitor
    // never sees that competitor's metrics (P0 cross-tenant fix). Admins always do.
    const auditOwnerOnly = buildReportData(withMetrics, 'owner');
    expect(auditOwnerOnly.metrics).toBeNull();
    expect(auditOwnerOnly.revenue).toBeNull();
    expect(buildReportData(withMetrics, 'owner', { storeOwner: false }).metrics).toBeNull();
    expect(buildReportData(withMetrics, 'admin').metrics?.monthlySessions).toBe(50_000);
  });

  it('offers the experiment estimate to the owner and admins only, with their own numbers', () => {
    const metrics = {
      monthlySessions: 50_000,
      conversionRate: 0.02,
      aov: 64,
      currency: 'GBP',
      source: 'manual' as const,
      updatedAt: new Date('2026-10-31T00:00:00Z'),
    };
    const rates = { date: '2026-12-07', perUsd: { USD: 1, GBP: 0.8 } };
    const row: AuditRowLike = { ...audit, store: { ...audit.store, metrics } };
    const own = { storeOwner: true, features: ALL_FEATURES, paid: true, rates };
    const { source: _s, updatedAt: _u, ...numbers } = metrics;
    expect(buildReportData(row, 'owner', own).experimentInputs).toEqual({
      metrics: numbers,
      rates,
    });
    expect(buildReportData(row, 'admin', { rates }).experimentInputs?.metrics).toEqual(numbers);
    // Someone who audited a store they do not own can plan a test, but never sees its numbers.
    expect(buildReportData(row, 'owner', { ...own, storeOwner: false }).experimentInputs).toEqual({
      metrics: null,
      rates,
    });
    // Share links (and the PDFs rendered from them), anonymous creators, plans without revenue
    // estimates and free reports get nothing.
    for (const data of [
      buildReportData(row, 'share', own),
      buildReportData(row, 'creator', own),
      buildReportData(row, 'owner', {
        ...own,
        features: { ...ALL_FEATURES, revenueEstimates: false },
      }),
      buildReportData(row, 'owner', { ...own, paid: false }),
    ])
      expect(data.experimentInputs).toBeNull();
  });

  it('shows estimates in US dollars when the merchant entered another currency (ADR-017)', () => {
    const uplift = {
      metric: 'conversion_rate',
      low: 0.05,
      high: 0.1,
      source: { url: 'https://example.org/study', note: 'Example study: +5–10%' },
    };
    const inCurrency = (currency: string, aov: number): AuditRowLike => ({
      ...audit,
      store: {
        ...audit.store,
        metrics: {
          monthlySessions: 50_000,
          conversionRate: 0.02,
          aov,
          currency,
          source: 'manual' as const,
          updatedAt: new Date('2026-10-31T00:00:00Z'),
        },
      },
      findings: [finding(1, { check: { uplift, upliftOverride: null } })],
    });
    // Synthetic rates: 0.8 GBP per US dollar, so a £64 AOV is $80.
    const rates = { date: '2026-12-07', perUsd: { USD: 1, GBP: 0.8 } };

    const gbp = buildReportData(inCurrency('GBP', 64), 'owner', { storeOwner: true, rates });
    expect(gbp.findings[0]?.revenue).toMatchObject({
      currency: 'USD',
      lowMonthly: 4000,
      highMonthly: 8000,
    });
    expect(gbp.findings[0]?.revenue?.assumptions[0]).toContain(
      '$80.00 AOV (≈ converted from GBP 64.00)',
    );
    expect(gbp.revenue).toMatchObject({ currency: 'USD', aov: 80 });
    expect(gbp.revenue?.conversionNote).toBe(
      '≈ converted from GBP at the European Central Bank reference rate of Dec 7, 2026',
    );
    // The merchant's own figures are kept as entered, for the edit form.
    expect(gbp.metrics).toMatchObject({ aov: 64, currency: 'GBP' });

    // Without rates nothing is converted: the store's currency stays, shown by its ISO code.
    const noRates = buildReportData(inCurrency('GBP', 64), 'owner', { storeOwner: true });
    expect(noRates.findings[0]?.revenue).toMatchObject({
      currency: 'GBP',
      lowMonthly: 3200,
      highMonthly: 6400,
    });
    expect(noRates.revenue).toMatchObject({ currency: 'GBP', aov: 64, conversionNote: '' });

    // Currencies pegged to the dollar convert without any feed.
    const aed = buildReportData(inCurrency('AED', 293.8), 'owner', { storeOwner: true });
    expect(aed.revenue).toMatchObject({ currency: 'USD', aov: 80 });
    expect(aed.revenue?.conversionNote).toBe(
      '≈ converted from AED at the official fixed rate of 3.6725 AED per US dollar',
    );

    // Dollars stay as entered, with no note.
    const usd = buildReportData(inCurrency('USD', 80), 'owner', { storeOwner: true, rates });
    expect(usd.revenue).toMatchObject({ currency: 'USD', aov: 80, conversionNote: '' });
  });

  it('limits free-plan reports unless the creator unlocked the audit with their email', () => {
    const free = buildReportData(audit, 'owner', { paid: false });
    expect(free.limited).toBe(true);
    expect(free.findings).toHaveLength(FREE_FINDINGS);
    // Decision D5: the audit its anonymous creator claimed by confirming their email is full.
    for (const viewer of ['owner', 'share'] as const) {
      const unlocked = buildReportData(audit, viewer, { paid: false, unlocked: true });
      expect(unlocked.limited).toBe(false);
      expect(unlocked.findings).toHaveLength(7);
      expect(unlocked.hiddenCount).toBe(0);
      // Implementation steps stay with staff whatever the unlock.
      expect(unlocked.fixesHidden).toBe(true);
      expect(unlocked.findings.every((f) => f.fixGuide.steps.length === 0)).toBe(true);
    }
    // Still anonymous (not claimed yet): the email gate applies.
    expect(buildReportData(audit, 'creator', { unlocked: true }).gated).toBe(true);
  });

  it('never puts hidden findings in a restricted report’s revenue summary', () => {
    const uplift = {
      metric: 'conversion_rate',
      low: 0.05,
      high: 0.1,
      source: { url: 'https://example.org/study', note: 'Example study: +5–10%' },
    };
    const metrics = {
      monthlySessions: 50_000,
      conversionRate: 0.02,
      aov: 80,
      currency: 'USD',
      source: 'manual' as const,
      updatedAt: new Date('2026-10-31T00:00:00Z'),
    };
    const rows = [1, 2, 3, 4, 5].map((i) =>
      finding(i, { check: { uplift, upliftOverride: null } }),
    );
    const data = buildReportData(
      { ...audit, store: { ...audit.store, metrics }, findings: rows },
      'owner',
      { storeOwner: true, paid: false },
    );
    expect(data.limited).toBe(true);
    const visible = new Set(data.findings.map((f) => f.id));
    expect(data.revenue?.estimatedCount).toBe(5); // totals still cover every finding
    expect(data.revenue?.top.every((f) => visible.has(f.id))).toBe(true);
    expect(data.revenue?.top).toHaveLength(FREE_FINDINGS);
  });

  it('never sends gated viewers a link to the full report', () => {
    const withPdf: AuditRowLike = {
      ...audit,
      shareToken: 'SHARE_SECRET_9f3',
      pdfStatus: 'ready',
      pdfUrl: 'https://cdn/x.pdf',
    };
    const gated = buildReportData(withPdf, 'creator');
    expect(gated.gated).toBe(true);
    expect(gated.audit.shareToken).toBeNull();
    expect(gated.audit.pdfUrl).toBeNull();
    expect(JSON.stringify(gated)).not.toContain('SHARE_SECRET_9f3');
    const owner = buildReportData(withPdf, 'owner');
    expect(owner.audit.shareToken).toBe('SHARE_SECRET_9f3');
    expect(owner.audit.pdfUrl).toBe('https://cdn/x.pdf');
  });

  it('tolerates malformed JSON columns by falling back safely', () => {
    const broken: AuditRowLike = {
      ...audit,
      findings: [finding(1, { evidence: 'garbage', fixGuide: null })],
      categoryScores: { nope: true },
    };
    const data = buildReportData(broken, 'admin');
    expect(data.findings[0]?.evidence).toEqual([]);
    expect(data.findings[0]?.fixGuide.steps).toHaveLength(1);
    expect(data.categoryScores).toBeNull();
  });
  it('keeps Shopify fix guides unchanged and rewrites them for WooCommerce stores', () => {
    const shopify = buildReportData(audit, 'admin');
    expect(shopify.findings.find((f) => f.id === 'f1')?.fixGuide.steps).toEqual(['s1']);
    // Customers never receive implementation steps (hire-a-developer call to action instead).
    const owner = buildReportData(audit, 'owner');
    expect(owner.fixesHidden).toBe(true);
    expect(owner.findings.every((f) => f.fixGuide.steps.length === 0)).toBe(true);
    expect(owner.findings.find((f) => f.id === 'f1')?.fixGuide.what).toBeTruthy();

    const woo = buildReportData(
      {
        ...audit,
        store: { ...audit.store, platform: 'woocommerce' },
        findings: [finding(1, { checkId: 'pdp.sticky_atc' }), finding(2)],
      },
      'admin',
    );
    const sticky = woo.findings.find((f) => f.id === 'f1');
    expect(sticky?.fixGuide.steps.join(' ')).toMatch(/Elementor|WooCommerce/);
    // No Woo override for an unknown check id: neutral steps, never Shopify menus.
    expect(woo.findings.find((f) => f.id === 'f2')?.fixGuide.steps[0]).toMatch(/WordPress admin/);
    expect(sticky && 'platformSpecific' in sticky.fixGuide).toBe(false);
  });
});

describe('entry page ("Your page")', () => {
  const landingFinding = (i: number, status: FindingRowLike['status']) =>
    finding(100 + i, {
      checkId: `landing.check_${i}`,
      pageType: 'landing',
      category: 'navigation_discovery',
      status,
    });

  it('reports a pasted landing page first and keeps its issues out of the store list', () => {
    const data = buildReportData(
      {
        ...audit,
        entryUrl: 'https://s.example/pages/hidden-benefits',
        findings: [...audit.findings, landingFinding(1, 'pass'), landingFinding(2, 'fail')],
      },
      'admin',
    );
    expect(data.entryPage?.kind).toBe('landing');
    expect(data.entryPage?.findings.map((f) => f.checkId)).toEqual(
      expect.arrayContaining(['landing.check_1', 'landing.check_2']),
    );
    expect(data.entryPage?.score).toBe(50);
    expect(data.entryPage?.sharedWithStore).toBe(false);
    expect(data.findings.some((f) => f.pageType === 'landing')).toBe(false);
  });

  it('uses the product findings for a pasted product link (also kept in the store list)', () => {
    const data = buildReportData(
      { ...audit, entryUrl: 'https://s.example/products/linen-shirt' },
      'admin',
    );
    expect(data.entryPage?.kind).toBe('product');
    expect(data.entryPage?.sharedWithStore).toBe(true);
    expect(data.entryPage?.findings.length).toBeGreaterThan(0);
    expect(data.findings.some((f) => f.pageType === 'product')).toBe(true);
  });

  it('has no entry page for a homepage audit', () => {
    expect(buildReportData(audit, 'admin').entryPage).toBeNull();
  });
});
