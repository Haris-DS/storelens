import { beforeAll, describe, expect, it } from 'vitest';
import type { CheckContext, PageView } from '../../src/index';
import type { OverlayReport, PopupObservation } from '@storelens/shared';
import ga4 from '../../src/checks/global/global.analytics_ga4';
import behaviour from '../../src/checks/global/global.behaviour_analytics';
import abTesting from '../../src/checks/global/global.ab_testing_ready';
import popupTiming from '../../src/checks/global/global.popup_timing';
import popupIntrusive from '../../src/checks/global/global.popup_intrusive';
import overlayBlocksBuy from '../../src/checks/pdp/pdp.overlay_blocks_buy';
import { contextFor, homePage, productPage } from '../../src/testing/index';
import { evaluate, expectEvidence } from '../helpers';

const box = { x: 0, y: 0, w: 390, h: 600 };

function popup(overrides: Partial<PopupObservation> = {}): PopupObservation {
  return {
    kind: 'newsletter',
    appearedAfterMs: 1500,
    coverage: 0.5,
    hasEmailInput: true,
    hasOffer: true,
    text: 'Get 10% off your first order',
    close: { w: 44, h: 44 },
    locksScroll: true,
    box,
    screenshot: null,
    ...overrides,
  };
}

/** A context whose pages are cloned so each test can set its own capture fields. */
let home: CheckContext;
let product: CheckContext;
beforeAll(async () => {
  home = await contextFor(homePage(), 'home', { devices: ['mobile'] });
  product = await contextFor(productPage(), 'product', { devices: ['mobile'] });
});

function withCapture(ctx: CheckContext, patch: (p: PageView) => object): CheckContext {
  for (const p of ctx.pages) Object.assign(p.capture, patch(p));
  return ctx;
}

const overlays = (o: Partial<OverlayReport>) => () => ({
  overlays: { watchedMs: 8000, popups: [], floating: [], ...o },
});

describe('global.analytics_ga4', () => {
  it('passes when GA4 sent data', () => {
    const ctx = withCapture(home, () => ({ pixelHits: [{ key: 'ga4', count: 2, ids: ['G-1'] }] }));
    const res = evaluate(ga4, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('fails when network was recorded and no GA4 was found', () => {
    const ctx = withCapture(home, () => ({ pixelHits: [] }));
    const res = evaluate(ga4, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
  it('is not detectable without network data', () => {
    const ctx = withCapture(home, () => ({ pixelHits: undefined }));
    expect(evaluate(ga4, ctx).status).toBe('not_detectable');
  });
});

describe('global.behaviour_analytics', () => {
  it('passes with Microsoft Clarity firing', () => {
    const ctx = withCapture(home, () => ({ pixelHits: [{ key: 'clarity', count: 1, ids: [] }] }));
    const res = evaluate(behaviour, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('does not pass without a heatmap tool', () => {
    const ctx = withCapture(home, () => ({ pixelHits: [] }));
    expect(['fail', 'warning']).toContain(evaluate(behaviour, ctx).status);
  });
});

describe('global.ab_testing_ready', () => {
  it('passes with an A/B testing tool', () => {
    const ctx = withCapture(home, () => ({ pixelHits: [{ key: 'vwo', count: 1, ids: [] }] }));
    expect(evaluate(abTesting, ctx).status).toBe('pass');
  });
  it('warns without one', () => {
    const ctx = withCapture(home, () => ({ pixelHits: [] }));
    const res = evaluate(abTesting, ctx);
    expect(res.status).toBe('warning');
    expectEvidence(res);
  });
});

describe('global.popup_timing', () => {
  it('fails when a marketing popup appears in the first seconds', () => {
    const res = evaluate(popupTiming, withCapture(home, overlays({ popups: [popup()] })));
    expect(res.status).toBe('fail');
    expectEvidence(res);
    expect(res.summary).toContain('1.5s');
  });
  it('passes when the popup waits, and ignores cookie banners', () => {
    const ctx = withCapture(
      home,
      overlays({
        popups: [popup({ kind: 'cookie', appearedAfterMs: 500 }), popup({ appearedAfterMs: 6000 })],
      }),
    );
    expect(evaluate(popupTiming, ctx).status).toBe('pass');
  });
  it('passes with no popups and is not detectable when not watched', () => {
    expect(evaluate(popupTiming, withCapture(home, overlays({}))).status).toBe('pass');
    expect(
      evaluate(
        popupTiming,
        withCapture(home, () => ({ overlays: undefined })),
      ).status,
    ).toBe('not_detectable');
  });
  it('is not verifiable when the watch was cut short (slow page), but still fails early popups', () => {
    const short = evaluate(
      popupTiming,
      withCapture(home, overlays({ watchedMs: 2400, firstLookMs: 1800 })),
    );
    expect(short.status).toBe('not_detectable');
    expect(short.summary).toContain('2.4s');
    const early = evaluate(
      popupTiming,
      withCapture(
        home,
        overlays({
          watchedMs: 2400,
          firstLookMs: 1000,
          popups: [popup({ appearedAfterMs: 1400 })],
        }),
      ),
    );
    expect(early.status).toBe('fail');
  });
  it('does not credit a slow page for a popup that was already open at the first look', () => {
    const late = evaluate(
      popupTiming,
      withCapture(
        home,
        overlays({
          watchedMs: 9600,
          firstLookMs: 9200,
          popups: [popup({ appearedAfterMs: 9200 })],
        }),
      ),
    );
    expect(late.status).toBe('not_detectable');
    expect(late.summary).toContain('already open');
    // Open at a first look under 4s: it appeared at that time or sooner.
    const soon = evaluate(
      popupTiming,
      withCapture(
        home,
        overlays({
          watchedMs: 8000,
          firstLookMs: 1800,
          popups: [popup({ appearedAfterMs: 1800 })],
        }),
      ),
    );
    expect(soon.status).toBe('fail');
    expect(soon.summary).toContain('within 1.8s');
    // Seen after the first look: timed to the poll, so it is credited as before.
    const waited = evaluate(
      popupTiming,
      withCapture(
        home,
        overlays({
          watchedMs: 8000,
          firstLookMs: 1800,
          popups: [popup({ appearedAfterMs: 6200 })],
        }),
      ),
    );
    expect(waited.status).toBe('pass');
  });
});

describe('global.popup_intrusive', () => {
  it('fails on a full-screen popup without a close button', () => {
    const ctx = withCapture(home, overlays({ popups: [popup({ coverage: 0.95, close: null })] }));
    const res = evaluate(popupIntrusive, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
  it('warns on a tiny close button', () => {
    const ctx = withCapture(home, overlays({ popups: [popup({ close: { w: 18, h: 18 } })] }));
    const res = evaluate(popupIntrusive, ctx);
    expect(res.status).toBe('warning');
    expect(res.summary).toContain('18×18px');
  });
  it('passes on an easy-to-close popup', () => {
    expect(
      evaluate(popupIntrusive, withCapture(home, overlays({ popups: [popup()] }))).status,
    ).toBe('pass');
  });
  it('only passes after a long enough watch; problems seen in a short one still count', () => {
    for (const popups of [[], [popup()]]) {
      const res = evaluate(
        popupIntrusive,
        withCapture(home, overlays({ watchedMs: 3000, popups })),
      );
      expect(res.status).toBe('not_detectable');
      expect(res.summary).toContain('3s');
    }
    const tiny = evaluate(
      popupIntrusive,
      withCapture(
        home,
        overlays({ watchedMs: 3000, popups: [popup({ close: { w: 18, h: 18 } })] }),
      ),
    );
    expect(tiny.status).toBe('warning');
  });
});

describe('pdp.overlay_blocks_buy', () => {
  it('fails when a chat bubble covers Add to cart', () => {
    const ctx = withCapture(
      product,
      overlays({ atcCoveredBy: { kind: 'chat', label: 'Chat with us' } }),
    );
    const res = evaluate(overlayBlocksBuy, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
    expect(res.summary).toContain('chat bubble');
  });
  it('passes when nothing covers it; not detectable when untested', () => {
    expect(
      evaluate(overlayBlocksBuy, withCapture(product, overlays({ atcCoveredBy: null }))).status,
    ).toBe('pass');
    expect(evaluate(overlayBlocksBuy, withCapture(product, overlays({}))).status).toBe(
      'not_detectable',
    );
  });
});
