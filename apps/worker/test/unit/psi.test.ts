import { describe, expect, it } from 'vitest';
import { normalizePsi } from '../../src/services/psi';

const RAW = {
  id: 'https://store.example/',
  loadingExperience: {
    metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2890, category: 'AVERAGE' },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 12, category: 'AVERAGE' },
      INTERACTION_TO_NEXT_PAINT: { percentile: 180, category: 'FAST' },
    },
    overall_category: 'AVERAGE',
    origin_fallback: true,
  },
  lighthouseResult: {
    finalDisplayedUrl: 'https://store.example/',
    categories: { performance: { score: 0.47 } },
    audits: {
      'largest-contentful-paint': { numericValue: 4120.5 },
      'cumulative-layout-shift': { numericValue: 0.031 },
      'total-blocking-time': { numericValue: 890 },
      'first-contentful-paint': { numericValue: 1800 },
      'speed-index': { numericValue: 5200 },
      'server-response-time': { numericValue: 610 },
      'total-byte-weight': { numericValue: 4_200_000 },
      'third-party-summary': {
        details: {
          items: [{}, {}, {}, {}, {}, {}, {}],
          summary: { wastedMs: 1200, wastedBytes: 900000 },
        },
      },
      'unused-javascript': { numericValue: 3000 },
    },
  },
};

describe('normalizePsi', () => {
  it('maps lab and field metrics, scores and third-party summary', () => {
    const r = normalizePsi(RAW, 'https://store.example/', 'mobile');
    expect(r.performanceScore).toBe(47);
    expect(r.lab).toEqual({
      lcpMs: 4120.5,
      cls: 0.031,
      tbtMs: 890,
      fcpMs: 1800,
      speedIndexMs: 5200,
      ttfbMs: 610,
      totalByteWeight: 4_200_000,
      thirdPartyCount: 7,
      thirdPartyBlockingMs: 1200,
      renderBlockingMs: null,
      unusedJsBytes: null,
      imageSavingsBytes: null,
      bootupMs: null,
    });
    expect(r.field).toEqual({
      lcpMs: 2890,
      cls: 0.12,
      inpMs: 180,
      overallCategory: 'AVERAGE',
      scope: 'origin',
    });
    expect(r.finalUrl).toBe('https://store.example/');
  });
  it('handles missing field data and missing audits', () => {
    const r = normalizePsi(
      { lighthouseResult: { categories: { performance: { score: null } }, audits: {} } },
      'https://x.example/',
      'desktop',
    );
    expect(r.field).toBeNull();
    expect(r.performanceScore).toBeNull();
    expect(r.lab.lcpMs).toBeNull();
    expect(r.strategy).toBe('desktop');
  });
  it('rejects malformed payloads', () => {
    expect(() =>
      normalizePsi({ lighthouseResult: { categories: 'nope' } }, 'https://x.example/', 'mobile'),
    ).toThrow();
  });
});

describe('normalizePsi opportunities', () => {
  it('reads render-blocking, unused JS, image savings and bootup time', () => {
    const r = normalizePsi(
      {
        lighthouseResult: {
          audits: {
            'render-blocking-resources': { numericValue: 420, details: { overallSavingsMs: 420 } },
            'unused-javascript': { details: { overallSavingsBytes: 310_000 } },
            'modern-image-formats': { details: { overallSavingsBytes: 200_000 } },
            'offscreen-images': { details: { overallSavingsBytes: 50_000 } },
            'bootup-time': { numericValue: 1800 },
          },
        },
      },
      'https://shop.example/',
      'mobile',
    );
    expect(r.lab.renderBlockingMs).toBe(420);
    expect(r.lab.unusedJsBytes).toBe(310_000);
    expect(r.lab.imageSavingsBytes).toBe(250_000);
    expect(r.lab.bootupMs).toBe(1800);
  });
  it('leaves opportunities null when Lighthouse did not report them', () => {
    const r = normalizePsi({ lighthouseResult: { audits: {} } }, 'https://shop.example/', 'mobile');
    expect(r.lab.renderBlockingMs).toBeNull();
    expect(r.lab.imageSavingsBytes).toBeNull();
  });
});
