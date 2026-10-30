import { describe, expect, it } from 'vitest';
import {
  type CheckContext,
  defineCheck,
  result,
  runDeterministicChecks,
  toFinding,
  type CheckSpec,
} from '../src/index.js';
import { buildContext, GENERIC_PLATFORM, SHOPIFY_PLATFORM } from '../src/testing/index.js';

const baseMeta = {
  category: 'product_page',
  pageType: 'product',
  devices: ['mobile'],
  appliesTo: ['shopify'],
  tags: [],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 1,
  title: 'Test check',
  whyItMatters: 'Because.',
  fixGuide: {
    what: 'Do the thing on {{productName}}.',
    why: 'Why.',
    steps: ['Open {{themeName}}', 'Toggle it'],
    freeOption: 'Theme setting',
    appOption: 'An app',
    measure: 'Watch the add-to-cart rate',
  },
} satisfies Omit<CheckSpec, 'id' | 'method'>;

function ctx(platform = SHOPIFY_PLATFORM): CheckContext {
  return buildContext([], { platform });
}

describe('defineCheck', () => {
  it('validates metadata and the method contract', () => {
    expect(() =>
      defineCheck({ ...baseMeta, id: 'bad id', method: 'rule', evaluate: () => null }),
    ).toThrow();
    expect(() => defineCheck({ ...baseMeta, id: 't.rule', method: 'rule' })).toThrow(
      /requires evaluate/,
    );
    expect(() => defineCheck({ ...baseMeta, id: 't.llm', method: 'llm' })).toThrow(
      /requires an llm spec/,
    );
    expect(() =>
      defineCheck({ ...baseMeta, id: 't.hybrid', method: 'hybrid', evaluate: () => null }),
    ).toThrow(/requires both/);
    const ok = defineCheck({ ...baseMeta, id: 't.ok', method: 'rule', evaluate: () => null });
    expect(ok.meta.id).toBe('t.ok');
  });
});

describe('runDeterministicChecks', () => {
  const passing = defineCheck({
    ...baseMeta,
    id: 't.pass',
    method: 'rule',
    evaluate: () =>
      result.pass([
        { kind: 'note', pageType: 'product', pageUrl: 'https://fixture.test/p', note: 'Found it.' },
      ]),
  });
  const failing = defineCheck({
    ...baseMeta,
    id: 't.fail',
    method: 'rule',
    tags: ['aov'],
    evaluate: () =>
      result.fail(
        [
          {
            kind: 'note',
            pageType: 'product',
            pageUrl: 'https://fixture.test/p',
            note: 'Missing.',
          },
        ],
        { confidence: 0.5, vars: { productName: 'Blue Hoodie' } },
      ),
  });
  const throwing = defineCheck({
    ...baseMeta,
    id: 't.throw',
    method: 'rule',
    evaluate: () => {
      throw new Error('boom');
    },
  });
  const invalid = defineCheck({
    ...baseMeta,
    id: 't.invalid',
    method: 'rule',
    // Evidence missing for a fail → invalid per CheckResultSchema.
    evaluate: () => ({ status: 'fail', confidence: 1, evidence: [] }),
  });
  const llmOnly = defineCheck({
    ...baseMeta,
    id: 't.llm',
    method: 'llm',
    llm: {
      promptName: 'test',
      promptVersion: 1,
      buildInput: () => ({ images: [], text: '' }),
      interpret: () => result.notDetectable('n/a'),
    },
  });
  const generic = defineCheck({
    ...baseMeta,
    id: 't.generic',
    method: 'rule',
    appliesTo: ['*'],
    evaluate: () => null,
  });

  it('computes priority, renders fix guides and flags AOV', () => {
    const { findings } = runDeterministicChecks([passing, failing], ctx());
    const pass = findings.find((f) => f.check.id === 't.pass')!;
    const fail = findings.find((f) => f.check.id === 't.fail')!;
    expect(pass.priorityScore).toBe(0);
    expect(fail.priorityScore).toBe(1); // (4 × 0.5) / 2
    expect(fail.isAov).toBe(true);
    expect(fail.fixGuide.what).toBe('Do the thing on Blue Hoodie.');
    expect(fail.fixGuide.steps[0]).toBe('Open Dawn');
  });

  it('never throws: errors and invalid results become not_detectable with the error recorded', () => {
    const errors: string[] = [];
    const { findings } = runDeterministicChecks([throwing, invalid], ctx(), {
      onError: (id) => errors.push(id),
    });
    expect(errors).toEqual(['t.throw']);
    const thrown = findings.find((f) => f.check.id === 't.throw')!;
    expect(thrown.status).toBe('not_detectable');
    expect(thrown.error).toContain('boom');
    const bad = findings.find((f) => f.check.id === 't.invalid')!;
    expect(bad.status).toBe('not_detectable');
    expect(bad.error).toBeDefined();
  });

  it('defers llm checks and skips checks that do not apply to the platform', () => {
    const shopify = runDeterministicChecks([llmOnly, generic, passing], ctx());
    expect(shopify.deferred.map((c) => c.id)).toEqual(['t.llm']);
    // generic returned null without llm spec → not_detectable with error
    expect(shopify.findings.find((f) => f.check.id === 't.generic')?.status).toBe('not_detectable');

    const other = runDeterministicChecks([llmOnly, generic, passing], ctx(GENERIC_PLATFORM));
    expect(other.deferred).toEqual([]);
    expect(other.findings.map((f) => f.check.id)).toEqual(['t.generic']);
  });

  it('toFinding marks LLM-sourced results', () => {
    const f = toFinding(passing.meta, result.notDetectable('skipped'), {}, { viaLlm: true });
    expect(f.viaLlm).toBe(true);
    expect(f.summary).toBe('skipped');
  });
});
