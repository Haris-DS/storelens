import { describe, expect, it } from 'vitest';
import type { PageCapture } from '@storelens/shared';
import lcp from '../../src/checks/global/global.lcp_mobile';
import cls from '../../src/checks/global/global.cls';
import pageWeight from '../../src/checks/global/global.page_weight';
import inp from '../../src/checks/global/global.inp_mobile';
import mainThread from '../../src/checks/global/global.main_thread_blocking';
import renderBlocking from '../../src/checks/global/global.render_blocking';
import imageDelivery from '../../src/checks/global/global.image_delivery';
import thirdParty from '../../src/checks/global/global.third_party_cost';
import unusedJs from '../../src/checks/global/global.unused_javascript';
import { buildContext, captureFixture, homePage, productPage } from '../../src/testing/index';
import { evaluate, expectEvidence, psiBundle, psiResult } from '../helpers';

describe('global.lcp_mobile', () => {
  it('is not_detectable without PSI data', async () => {
    const ctx = buildContext(
      [await captureFixture(homePage(), { pageType: 'home', device: 'mobile' })],
      { psi: null },
    );
    expect(evaluate(lcp, ctx).status).toBe('not_detectable');
  });

  it('passes on fast lab LCP and prefers field data when present', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const fast = evaluate(
      lcp,
      buildContext([home], { psi: psiBundle(psiResult({ lcpMs: 1800 })) }),
    );
    expect(fast.status).toBe('pass');
    expectEvidence(fast);
    expect(fast.evidence[0]?.note).toContain('1.8s');
    expect(fast.evidence[0]?.note).toContain('lab');

    const slowField = evaluate(
      lcp,
      buildContext([home], {
        psi: psiBundle(
          psiResult({
            lcpMs: 1800,
            field: { lcpMs: 4600, cls: 0.02, inpMs: 150, overallCategory: 'SLOW', scope: 'origin' },
          }),
        ),
      }),
    );
    expect(slowField.status).toBe('fail');
    expect(slowField.impact).toBe(5);
    expect(slowField.evidence[0]?.note).toContain('CrUX');
  });

  it('warns between 2.5s and 4s', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const res = evaluate(lcp, buildContext([home], { psi: psiBundle(psiResult({ lcpMs: 3200 })) }));
    expect(res.status).toBe('warning');
    expectEvidence(res);
  });
});

describe('global.cls', () => {
  it('passes under 0.1, warns under 0.25, fails above', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    expect(
      evaluate(cls, buildContext([home], { psi: psiBundle(psiResult({ cls: 0.03 })) })).status,
    ).toBe('pass');
    expect(
      evaluate(cls, buildContext([home], { psi: psiBundle(psiResult({ cls: 0.18 })) })).status,
    ).toBe('warning');
    const fail = evaluate(cls, buildContext([home], { psi: psiBundle(psiResult({ cls: 0.4 })) }));
    expect(fail.status).toBe('fail');
    expectEvidence(fail);
    expect(fail.evidence[0]?.metric?.value).toBe(0.4);
  });
  it('is not_detectable when PSI has no CLS', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    expect(
      evaluate(cls, buildContext([home], { psi: psiBundle(psiResult({ cls: null })) })).status,
    ).toBe('not_detectable');
  });
});

describe('global.page_weight', () => {
  function withResources(
    capture: PageCapture,
    transferBytes: number,
    thirdPartyHosts: string[],
  ): PageCapture {
    return { ...capture, resources: { ...capture.resources, transferBytes, thirdPartyHosts } };
  }

  it('passes light pages with few third parties', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const pdp = await captureFixture(productPage(), { pageType: 'product', device: 'mobile' });
    const ctx = buildContext([
      withResources(home, 900_000, ['cdn.shopify.com', 'fonts.googleapis.com', 'cdn.judge.me']),
      withResources(pdp, 1_200_000, ['cdn.shopify.com', 'cdn.judge.me']),
    ]);
    const res = evaluate(pageWeight, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
    // Platform/infra hosts are excluded from the third-party count.
    expect(res.evidence.find((e) => e.metric?.name === 'Third-party hosts')?.metric?.value).toBe(1);
  });

  it('warns on heavy pages and fails on very heavy pages or script sprawl', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    expect(
      evaluate(pageWeight, buildContext([withResources(home, 3.5 * 1024 * 1024, [])])).status,
    ).toBe('warning');
    expect(
      evaluate(pageWeight, buildContext([withResources(home, 6 * 1024 * 1024, [])])).status,
    ).toBe('fail');
    const hosts = Array.from({ length: 21 }, (_, i) => `app${i}.example.com`);
    const sprawl = evaluate(pageWeight, buildContext([withResources(home, 1_000_000, hosts)]));
    expect(sprawl.status).toBe('fail');
    expect(sprawl.summary).toContain('21 third-party');
  });

  it('uses the larger of captured and PSI byte weight', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const res = evaluate(
      pageWeight,
      buildContext([withResources(home, 500_000, [])], {
        psi: psiBundle(psiResult({ totalByteWeight: 4 * 1024 * 1024 })),
      }),
    );
    expect(res.status).toBe('warning');
  });
});

describe('PageSpeed opportunity checks', () => {
  const home = () => captureFixture(homePage(), { pageType: 'home', device: 'mobile' });

  it('global.inp_mobile uses field INP only', async () => {
    const page = await home();
    const noField = evaluate(inp, buildContext([page], { psi: psiBundle(psiResult()) }));
    expect(noField.status).toBe('not_detectable');
    const field = (inpMs: number) =>
      psiResult({
        field: { lcpMs: 2000, cls: 0.02, inpMs, overallCategory: 'AVERAGE', scope: 'page' },
      });
    expect(evaluate(inp, buildContext([page], { psi: psiBundle(field(150)) })).status).toBe('pass');
    expect(evaluate(inp, buildContext([page], { psi: psiBundle(field(320)) })).status).toBe(
      'warning',
    );
    const slow = evaluate(inp, buildContext([page], { psi: psiBundle(field(650)) }));
    expect(slow.status).toBe('fail');
    expect(slow.evidence[0]?.note).toContain('CrUX');
    expectEvidence(slow);
  });

  it('lab opportunities pass, warn and fail on thresholds', async () => {
    const page = await home();
    const run = (check: typeof renderBlocking, lab: Parameters<typeof psiResult>[0]) =>
      evaluate(check, buildContext([page], { psi: psiBundle(psiResult(lab)) })).status;
    expect(run(renderBlocking, { renderBlockingMs: 80 })).toBe('pass');
    expect(run(renderBlocking, { renderBlockingMs: 300 })).toBe('warning');
    expect(run(renderBlocking, { renderBlockingMs: 900 })).toBe('fail');
    expect(run(imageDelivery, { imageSavingsBytes: 50_000 })).toBe('pass');
    expect(run(imageDelivery, { imageSavingsBytes: 900_000 })).toBe('fail');
    expect(run(thirdParty, { thirdPartyBlockingMs: 1500 })).toBe('fail');
    expect(run(unusedJs, { unusedJsBytes: 300_000 })).toBe('warning');
    expect(run(mainThread, { tbtMs: 150 })).toBe('pass');
    expect(run(mainThread, { tbtMs: 700 })).toBe('fail');
  });

  it('is not_detectable when the opportunity was not reported (older audits)', async () => {
    const page = await home();
    expect(
      evaluate(renderBlocking, buildContext([page], { psi: psiBundle(psiResult()) })).status,
    ).toBe('not_detectable');
  });
});
