import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { ALL_CHECKS, CheckContext, runDeterministicChecks } from '@storelens/checks';
import { captureFixture, homePage, productPage, SHOPIFY_PLATFORM } from '@storelens/checks/testing';
import sharp from 'sharp';
import type { Env } from '../../src/env.js';
import { MockProvider } from '../../src/llm/provider.js';
import { runLlmStage } from '../../src/llm/stage.js';
import { artifactKey } from '../../src/pipeline/steps/capture-all.js';

const log = pino({ level: 'silent' });

const env = {
  LLM_PROVIDER: 'anthropic',
  ANTHROPIC_MODEL: 'claude-sonnet-5-5',
  ANTHROPIC_FAST_MODEL: 'claude-haiku-5-5',
  LLM_MAX_COST_CENTS_PER_AUDIT: 10,
} as Env;

describe('runLlmStage', () => {
  it('judges deferred checks from screenshots, personalizes actionable findings, and never invents results', async () => {
    const home = await captureFixture(
      homePage({ heroHeadline: 'Welcome to our store', heroCta: 'Shop now' }),
      { pageType: 'home', device: 'mobile' },
    );
    const pdp = await captureFixture(
      productPage({
        description: `<p>${'A relaxed everyday hoodie with a soft brushed interior for comfort. '.repeat(4)}</p>`,
      }),
      { pageType: 'product', device: 'mobile' },
    );
    const captures = [home, pdp];
    const ctx = new CheckContext({
      store: { url: 'https://fixture.test', domain: 'fixture.test', hostname: 'fixture.test' },
      platform: SHOPIFY_PLATFORM,
      pages: captures,
      psi: null,
      vars: { themeName: 'Dawn', storeName: 'Fixture Store', productName: 'Everyday Blue Hoodie' },
    });
    const { findings, deferred } = runDeterministicChecks(ALL_CHECKS, ctx);
    expect(deferred.map((c) => c.id).sort()).toEqual([
      'home.value_prop_above_fold',
      'pdp.description_structure',
    ]);

    // Fake full-page screenshots so images can be prepared.
    const png = await sharp({
      create: { width: 780, height: 2400, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const artifacts = new Map([
      [artifactKey('home', 'mobile'), { fullPagePng: png, scale: 2 }],
      [artifactKey('product', 'mobile'), { fullPagePng: png, scale: 2 }],
    ]);

    const provider = new MockProvider();
    provider.respondWith(
      // home.value_prop_above_fold
      {
        status: 'fail',
        confidence: 0.9,
        evidence: {
          region: 'top third of the mobile screenshot',
          quote: 'Welcome to our store',
          note: 'The hero says “Welcome to our store”; it does not say what is sold.',
        },
        reasoning: 'Generic welcome copy, no category or benefit.',
      },
      // pdp.description_structure
      {
        status: 'warning',
        confidence: 0.7,
        evidence: {
          region: 'below the add-to-cart button',
          quote: 'A relaxed everyday hoodie',
          note: 'One long paragraph; benefits are present but not scannable.',
        },
        reasoning: 'Partial structure.',
      },
      // personalization (fast model)
      {
        items: [
          {
            checkId: 'home.value_prop_above_fold',
            title: 'Your homepage hero doesn’t say what Fixture Store sells',
            why: 'The first screen reads “Welcome to our store”, so new visitors can’t tell you sell hoodies.',
          },
          { checkId: 'not.a.real.check', title: 'x', why: 'y' },
        ],
      },
    );

    const res = await runLlmStage({
      auditId: 'a1',
      env,
      ctx,
      deferred,
      findings,
      captures,
      artifacts,
      log,
      provider,
    });

    expect(res.findings).toHaveLength(2);
    const vp = res.findings.find((f) => f.check.id === 'home.value_prop_above_fold');
    expect(vp?.status).toBe('fail');
    expect(vp?.viaLlm).toBe(true);
    expect(vp?.confidence).toBe(0.9);
    expect(vp?.evidence.some((e) => e.text === 'Welcome to our store')).toBe(true);
    expect(res.findings.find((f) => f.check.id === 'pdp.description_structure')?.status).toBe(
      'warning',
    );

    // Images were attached: 2 above-the-fold shots for the homepage check (mobile only captured → 1), 1 full page for PDP.
    expect(provider.calls[0]?.images.length).toBe(1);
    expect(provider.calls[1]?.images.length).toBe(1);
    expect(provider.calls[0]?.model).toBe('claude-sonnet-5-5');
    expect(provider.calls[2]?.model).toBe('claude-haiku-5-5');
    expect(provider.calls[2]?.user).toContain('Store facts');
    expect(provider.calls[2]?.user).toContain('Everyday Blue Hoodie');

    // Personalization: unknown checkIds are dropped.
    expect(res.personalization.size).toBe(1);
    expect(res.personalization.get('home.value_prop_above_fold')?.title).toContain('Fixture Store');
    expect(res.costCents).toBeGreaterThan(0);
    expect(res.summary).toMatch(/2\/2 AI checks judged, 1 findings personalized/);
  });

  it('marks deferred checks not_detectable when the provider has nothing to say', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const ctx = new CheckContext({
      store: { url: 'https://fixture.test', domain: 'fixture.test', hostname: 'fixture.test' },
      platform: SHOPIFY_PLATFORM,
      pages: [home],
      psi: null,
      vars: {},
    });
    const { findings, deferred } = runDeterministicChecks(ALL_CHECKS, ctx);
    const png = await sharp({
      create: { width: 780, height: 1688, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const res = await runLlmStage({
      auditId: 'a2',
      env,
      ctx,
      deferred,
      findings,
      captures: [home],
      artifacts: new Map([[artifactKey('home', 'mobile'), { fullPagePng: png, scale: 2 }]]),
      log,
      provider: new MockProvider(),
    });
    expect(res.findings.every((f) => f.status === 'not_detectable')).toBe(true);
    expect(res.personalization.size).toBe(0);
  });
});
