import { describe, expect, it } from 'vitest';
import valueProp from '../../src/checks/home/home.value_prop_above_fold.js';
import primaryCta from '../../src/checks/home/home.primary_cta.js';
import socialProof from '../../src/checks/home/home.social_proof.js';
import bestsellers from '../../src/checks/home/home.bestsellers.js';
import { contextFor, homePage } from '../../src/testing/index.js';
import { evaluate, expectEvidence } from '../helpers.js';

describe('home.value_prop_above_fold (llm)', () => {
  it('builds an input with above-the-fold text and both screenshots', async () => {
    const ctx = await contextFor(homePage(), 'home');
    const input = valueProp.llm!.buildInput(ctx);
    expect(input).not.toBeNull();
    expect(input!.images).toEqual([
      { pageType: 'home', device: 'mobile', kind: 'aboveFold' },
      { pageType: 'home', device: 'desktop', kind: 'aboveFold' },
    ]);
    expect(input!.text).toContain('Heavyweight basics, made to last');
    expect(input!.text).toContain('fixture.test');
  });
  it('returns null input when the homepage is missing', async () => {
    const ctx = await contextFor(homePage(), 'collection');
    expect(valueProp.llm!.buildInput(ctx)).toBeNull();
  });
  it('interprets LLM output into evidence-backed results', async () => {
    const ctx = await contextFor(homePage(), 'home', { devices: ['mobile'] });
    const fail = valueProp.llm!.interpret(
      {
        status: 'fail',
        confidence: 0.85,
        evidence: {
          region: 'hero banner',
          quote: 'Welcome to our store',
          note: 'The hero only says “Welcome to our store”; the product type is not stated.',
        },
        reasoning: 'No product category or audience is named above the fold.',
      },
      ctx,
    );
    expect(fail.status).toBe('fail');
    expect(fail.confidence).toBe(0.85);
    expectEvidence(fail);
    expect(fail.evidence[1]?.text).toBe('Welcome to our store');

    const nd = valueProp.llm!.interpret(
      {
        status: 'not_detectable',
        confidence: 0,
        evidence: { region: 'n/a', note: 'Screenshot is blank.' },
        reasoning: '',
      },
      ctx,
    );
    expect(nd.status).toBe('not_detectable');
    expect(nd.evidence).toEqual([]);
  });
});

describe('home.primary_cta', () => {
  it('passes with a specific shopping CTA above the fold', async () => {
    const ctx = await contextFor(homePage({ heroCta: 'Shop the collection' }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(primaryCta, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toContain('Shop the collection');
  });
  it('warns on a weak CTA label', async () => {
    const ctx = await contextFor(homePage({ heroCta: 'Learn more' }), 'home', {
      devices: ['mobile'],
    });
    expect(evaluate(primaryCta, ctx).status).toBe('warning');
  });
  it('fails when the CTA is below the fold or missing', async () => {
    const missing = await contextFor(homePage({ heroCta: null }), 'home', { devices: ['mobile'] });
    expect(evaluate(primaryCta, missing).status).toBe('fail');
    // Hero content is vertically centred, so the hero must be ~2× the viewport to push the CTA below the fold.
    const below = await contextFor(homePage({ heroHeight: 2000 }), 'home', { devices: ['mobile'] });
    const res = evaluate(primaryCta, below);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('home.social_proof', () => {
  it('passes with a rating summary', async () => {
    const ctx = await contextFor(homePage({ socialProof: true }), 'home', { devices: ['mobile'] });
    const res = evaluate(socialProof, ctx);
    expect(res.status).toBe('pass');
    expectEvidence(res);
  });
  it('passes with press logos ("As seen in")', async () => {
    const ctx = await contextFor(homePage({ pressLogos: true }), 'home', { devices: ['mobile'] });
    expect(evaluate(socialProof, ctx).status).toBe('pass');
  });
  it('fails with nothing', async () => {
    const ctx = await contextFor(homePage(), 'home', { devices: ['mobile'] });
    const res = evaluate(socialProof, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('home.bestsellers', () => {
  it('passes with a priced product grid', async () => {
    const ctx = await contextFor(homePage({ featuredProducts: 4 }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(bestsellers, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toContain('4 products');
  });
  it('warns when prices are hidden', async () => {
    const ctx = await contextFor(homePage({ featuredWithPrices: false }), 'home', {
      devices: ['mobile'],
    });
    expect(evaluate(bestsellers, ctx).status).toBe('warning');
  });
  it('fails without a grid', async () => {
    const ctx = await contextFor(homePage({ featuredProducts: 0 }), 'home', {
      devices: ['mobile'],
    });
    const res = evaluate(bestsellers, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});
