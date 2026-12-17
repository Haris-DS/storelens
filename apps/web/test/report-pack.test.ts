import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  CHECK_CATEGORIES,
  COMPANION_DOCUMENTS,
  REPORT_DOCUMENT_TITLES,
  type CategoryScore,
  type CompanionDocument,
} from '@storelens/shared';
import { getCheck, RENEWAL_TERMS_ADVICE, toFinding } from '@storelens/checks';
import { FindingCard } from '@storelens/ui';
import { CompanionReport } from '@/components/report/print/print-pack';
import { PrintReport } from '@/components/report/print/print-report';
import { buildPrintModel } from '@/lib/print-report';
import { buildReportData, type AuditRowLike, type FindingRowLike } from '@/lib/report-data';
import { buildReportPack } from '@/lib/report-pack';
import { brandLogoKeyType, looksLikeImage } from '@/lib/report-logo';
import { proofPlanFor } from '@/lib/strategy';

vi.mock('server-only', () => ({}));

// Synthetic stores on reserved hosts only: no real store, audit, finding or score.

function finding(i: number, over: Partial<FindingRowLike> = {}): FindingRowLike {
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
    evidence: [],
    fixGuide: {
      what: `Do thing ${i}`,
      why: 'y',
      steps: ['s1'],
      freeOption: 'f',
      appOption: 'a',
      measure: 'm',
    },
    isAov: false,
    ...over,
  };
}

const score = (s: Partial<CategoryScore>): CategoryScore => ({
  score: null,
  passed: 0,
  failed: 0,
  warning: 0,
  notDetectable: 0,
  total: 0,
  ...s,
});

const categoryScores = Object.fromEntries(CHECK_CATEGORIES.map((c) => [c, score({})]));
Object.assign(categoryScores, {
  product_page: score({ score: 55, passed: 1, failed: 3, warning: 1, total: 5 }),
  cart_checkout: score({ score: 50, failed: 1, total: 1 }),
});

const FINDINGS: FindingRowLike[] = [
  finding(1),
  finding(2, { impact: 3, effort: 4 }),
  finding(3, { status: 'warning', effort: 1 }),
  finding(4, { category: 'cart_checkout', pageType: 'cart' }),
  finding(5, { category: 'speed', pageType: 'home', impact: 4 }),
  // A page the journey did not capture: cited by no evidence ref.
  finding(6, { category: 'measurement', pageType: 'collection', impact: 2 }),
  finding(7, { status: 'pass', priorityScore: 0 }),
  finding(8, { status: 'not_detectable', priorityScore: 0, pageType: 'home' }),
];

const page = (pageType: 'home' | 'product' | 'cart', host: string) => ({
  pageType,
  device: 'mobile' as const,
  url: `https://${host}/${pageType === 'home' ? '' : pageType}`,
  finalUrl: null,
  screenshotUrls: {},
  metrics: { loadTimeMs: 1200 },
});

function audit(host: string, over: Partial<AuditRowLike> = {}): AuditRowLike {
  return {
    id: `a-${host.split('.')[0]}`,
    status: 'done',
    createdAt: new Date('2026-10-30T08:00:00Z'),
    startedAt: new Date('2026-10-30T08:00:00Z'),
    finishedAt: new Date('2026-10-30T08:02:00Z'),
    overallScore: 52,
    isLimited: false,
    shareToken: 'tok',
    pdfStatus: null,
    pdfUrl: null,
    userId: null,
    categoryScores,
    store: {
      id: `s-${host}`,
      url: `https://${host}`,
      domain: host,
      platform: 'shopify',
      themeName: 'Dawn',
    },
    findings: FINDINGS,
    pages: [page('home', host), page('product', host), page('cart', host)],
    ...over,
  };
}

const BRANDED = audit('northwind.example', {
  brand: {
    name: 'Northwind Supply',
    nameSource: 'site_name',
    logoSourceUrl: 'https://northwind.example/logo.png',
    logo: { key: 'audits/a-northwind/brand-logo-abc.png', contentType: 'image/png', bytes: 70 },
    capturedAt: '2026-10-30T08:01:00.000Z',
  },
});
const PLAIN = audit('plain-shop.example');
const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

function renderDoc(
  row: AuditRowLike,
  document: CompanionDocument | 'audit',
  logoSrc: string | null,
) {
  const data = buildReportData(row, 'share');
  return renderToStaticMarkup(
    document === 'audit'
      ? createElement(PrintReport, { data, insights: null, shareUrl: null, logoSrc })
      : createElement(CompanionReport, { document, data, insights: null, logoSrc }),
  );
}

const ALL_DOCS = ['audit', ...COMPANION_DOCUMENTS] as const;

describe('report pack references', () => {
  const pack = buildReportPack(buildPrintModel(buildReportData(BRANDED, 'share'), null));

  it('numbers every problem once, in order, and never a passed or unverified check', () => {
    expect(pack.findings.map((f) => f.ref)).toEqual(['F01', 'F02', 'F03', 'F04', 'F05', 'F06']);
    const ids = pack.findings.map((f) => f.item.finding.id);
    expect(ids).not.toContain('f7');
    expect(ids).not.toContain('f8');
  });

  it('links every roadmap item and experiment to an existing finding, both ways', () => {
    const fRefs = new Set(pack.findings.map((f) => f.ref));
    expect(pack.roadmap).toHaveLength(pack.findings.length);
    for (const r of pack.roadmap) {
      expect(fRefs.has(r.findingRef)).toBe(true);
      expect(pack.findings.find((f) => f.ref === r.findingRef)?.roadmap).toBe(r.ref);
      expect(r.kpi.length).toBeGreaterThan(0);
      expect(r.action.length).toBeGreaterThan(0);
    }
    for (const x of pack.experiments) {
      const r = pack.roadmap.find((i) => i.ref === x.roadmapRef);
      expect(r?.findingRef).toBe(x.findingRef);
      expect(r?.experiment).toBe(x.ref);
      expect(x.hypothesis).toMatch(/^If we /);
      expect(x.guardrails.length).toBeGreaterThanOrEqual(2);
      expect(x.decisionRule).toMatch(/95%/);
    }
  });

  it('measures speed and tracking fixes before and after instead of A/B testing them', () => {
    const speed = pack.roadmap.find((r) => r.finding.category === 'speed');
    const tracking = pack.roadmap.find((r) => r.finding.category === 'measurement');
    expect(speed?.experiment).toBeNull();
    expect(tracking?.experiment).toBeNull();
    expect(pack.fixes.map((r) => r.ref)).toEqual(
      expect.arrayContaining([speed?.ref, tracking?.ref]),
    );
  });

  it('cites the captured pages a finding was observed on', () => {
    expect(pack.evidence.map((e) => [e.ref, e.step.key])).toEqual([
      ['E01', 'home'],
      ['E02', 'product'],
      ['E03', 'cart'],
    ]);
    const cart = pack.findings.find((f) => f.item.finding.id === 'f4');
    expect(cart?.evidence).toEqual(['E03']);
    const uncaptured = pack.findings.find((f) => f.item.finding.id === 'f6');
    expect(uncaptured?.evidence).toEqual([]);
  });

  it('prints the same reference for the same finding in all five documents', () => {
    const html = Object.fromEntries(ALL_DOCS.map((d) => [d, renderDoc(BRANDED, d, LOGO)]));
    for (const f of pack.findings) {
      // The full report and the findings document print every finding with its ref.
      expect(html.audit).toContain(`<span class="pr-ref">${f.ref}</span> ${f.item.finding.title}`);
      expect(html.findings).toContain(
        `<span class="pr-ref">${f.ref}</span> ${f.item.finding.title}`,
      );
      // The technical results list the check with the same ref.
      expect(html.technical).toContain(`<span class="pr-ref">${f.ref}</span>`);
    }
    for (const r of pack.roadmap) {
      expect(html.roadmap).toContain(`<span class="pr-ref">${r.ref}</span>`);
      expect(html.audit).toContain(`<span class="pr-ref">${r.ref}</span>`);
    }
    for (const x of pack.experiments)
      expect(html.experiments).toContain(`data-experiment="${x.ref}"`);
  });
});

describe('a subscription that the page does not mention', () => {
  const meta = getCheck('pdp.subscribe_and_save')!.meta;
  const found = toFinding(
    meta,
    {
      status: 'fail',
      confidence: 0.9,
      summary: 'Add to cart starts a subscription that the purchase area does not mention.',
      evidence: [
        {
          kind: 'element',
          pageType: 'product',
          device: 'mobile',
          pageUrl: 'https://northwind.example/product',
          text: 'Add to cart',
          note: '“Add to cart” submits the plan “Deliver every 30 days”.',
        },
      ],
      advice: RENEWAL_TERMS_ADVICE,
      vars: { planName: '“Deliver every 30 days”' },
    },
    { themeName: 'Northwind internal v7' },
  );
  const row = finding(20, {
    checkId: meta.id,
    category: meta.category,
    impact: found.impact,
    effort: found.effort,
    confidence: found.confidence,
    isAov: found.isAov,
    title: found.title,
    summary: found.summary,
    whyItMatters: found.whyItMatters,
    evidence: found.evidence,
    fixGuide: found.fixGuide,
  });
  const data = buildReportData({ ...PLAIN, findings: [...FINDINGS, row] }, 'share');
  const pack = buildReportPack(buildPrintModel(data, null));
  const entry = pack.roadmap.find((r) => r.finding.id === row.id);
  const standard = /install a subscription app|create a plan|offer a “subscribe/i;

  const card = (viewer: 'share' | 'admin') => {
    const { findings, fixesHidden } = buildReportData({ ...PLAIN, findings: [row] }, viewer);
    const view = findings[0]!;
    return renderToStaticMarkup(
      createElement(FindingCard, {
        finding: view,
        defaultOpen: true,
        salesCase: { proveIt: proofPlanFor(view) },
        fixCta: fixesHidden ? 'Get this fixed' : undefined,
      }),
    );
  };

  it('tells the merchant in the web report how to show the three terms', () => {
    const html = card('share');
    expect(html).toContain('Subscription price and renewal are shown before Add to cart');
    expect(html).toContain(
      'show the amount due today, the renewal charge and how often it renews, for example “[amount] today, then [amount] every [number] days until you cancel”',
    );
    expect(html).not.toMatch(standard);
    expect(html).toContain('Fix it, then compare');
  });

  it('gives staff the steps for the same advice', () => {
    const html = card('admin');
    for (const term of [
      'Due today: [amount]',
      'Then [amount] for each renewal',
      'every [number] days until you cancel in your account',
      'The plan the button submits now is “Deliver every 30 days”.',
    ])
      expect(html).toContain(term);
    expect(html).not.toMatch(standard);
    expect(html).not.toContain('Northwind internal v7');
  });

  it('prints the same guidance in the PDFs', () => {
    for (const d of ['audit', 'roadmap', 'findings'] as const) {
      const html = renderToStaticMarkup(
        d === 'audit'
          ? createElement(PrintReport, { data, insights: null, shareUrl: null, logoSrc: null })
          : createElement(CompanionReport, { document: d, data, insights: null, logoSrc: null }),
      );
      expect(html).toContain(
        'show the amount due today, the renewal charge and how often it renews',
      );
      expect(html).not.toMatch(standard);
    }
  });

  it('never proposes to keep the charge hidden for half the shoppers', () => {
    expect(entry).toMatchObject({
      experiment: null,
      kpi: 'Cancellations and refund requests around the first renewal',
    });
    expect(pack.experiments.map((x) => x.title)).not.toContain(found.title);
  });
});

describe('report pack documents', () => {
  it('marks each print page with its own document type and running header', () => {
    for (const d of ALL_DOCS) {
      const html = renderDoc(BRANDED, d, LOGO);
      expect(html).toContain(`data-report-document="${d}"`);
      expect(html).toContain(`@top-left { content: "${REPORT_DOCUMENT_TITLES[d]}"`);
    }
  });

  it('puts logo, store name, document title, domain and dates, then the credit, in that order', () => {
    for (const d of ALL_DOCS) {
      const html = renderDoc(BRANDED, d, LOGO);
      const order = [
        `<img class="pr-pack-logo" src="${LOGO}" alt="Northwind Supply logo"/>`,
        '<p class="pr-pack-store" data-name-source="site_name">Northwind Supply</p>',
        `<h1 class="pr-pack-title">${REPORT_DOCUMENT_TITLES[d].replace('&', '&amp;')}</h1>`,
        '<span>northwind.example</span>',
        'Report date',
        'Evidence captured',
        'Prepared by StoreLens',
      ].map((s) => html.indexOf(s));
      expect(order.every((i) => i >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });

  it('gives a store without a logo a name-only cover: no image, no placeholder', () => {
    for (const d of ALL_DOCS) {
      const html = renderDoc(PLAIN, d, null);
      expect(html).toContain('data-cover-logo="no"');
      expect(html).not.toContain('<img');
      expect(html).toContain(
        '<p class="pr-pack-store" data-name-source="domain">plain-shop.example</p>',
      );
    }
  });

  it('never carries one store’s branding into another store’s documents', () => {
    for (const d of ALL_DOCS) {
      const html = renderDoc(PLAIN, d, null);
      expect(html).not.toMatch(/Northwind|northwind\.example|data:image/);
    }
  });

  it('discloses missing inputs instead of estimating them', () => {
    const roadmap = renderDoc(PLAIN, 'roadmap', null);
    expect(roadmap).toContain('Sources and gaps');
    expect(roadmap).toMatch(/no traffic, conversion, revenue/);
    expect(roadmap).toMatch(/contribution-margin sections need the store’s own business data/);
    const experiments = renderDoc(PLAIN, 'experiments', null);
    expect(experiments).toContain('Sample size and run time are not calculated');
    const technical = renderDoc(PLAIN, 'technical', null);
    expect(technical).toContain('No manual verification is recorded for this audit');
  });
});

describe('cover logo loading', () => {
  it('reads only the logo key the worker writes for this audit', () => {
    expect(brandLogoKeyType('audits/a1/brand-logo-Ab_3.png', 'a1')).toBe('image/png');
    expect(brandLogoKeyType('audits/a2/brand-logo-Ab_3.png', 'a1')).toBeNull();
    expect(brandLogoKeyType('audits/a1/report-Ab_3.pdf', 'a1')).toBeNull();
    expect(brandLogoKeyType('audits/a1/../x/brand-logo-a.png', 'a1')).toBeNull();
    expect(brandLogoKeyType('https://evil.example/brand-logo-a.png', 'a1')).toBeNull();
  });

  it('embeds only bytes that really are the stored image type', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    expect(looksLikeImage(png, 'image/png')).toBe(true);
    expect(looksLikeImage(new TextEncoder().encode('<html>'), 'image/png')).toBe(false);
    expect(looksLikeImage(new TextEncoder().encode('  <svg xmlns="x"/>'), 'image/svg+xml')).toBe(
      true,
    );
  });
});
