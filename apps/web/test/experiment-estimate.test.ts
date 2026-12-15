import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ExperimentScenario, UsdRates } from '@storelens/shared';
import { ExperimentEstimate, ExperimentResult } from '@/components/report/experiment-estimate';
import { RevenueSection } from '@/components/report/revenue-section';
import { TestsSection } from '@/components/report/strategy-sections';
import { readScenario, startingForm, type ScenarioForm } from '@/lib/experiment-scenario';
import type { ReportData } from '@/lib/report-data';
import type { CroStrategy, TestIdea } from '@/lib/strategy';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const RATES: UsdRates = { date: '2026-12-07', perUsd: { USD: 1, GBP: 0.8 } };
const METRICS = { monthlySessions: 42_000, conversionRate: 0.0215, aov: 64.5, currency: 'USD' };

const form = (over: Partial<ScenarioForm> = {}): ScenarioForm => ({
  sessions: '10000',
  baseline: '2.0',
  target: '2.2',
  aov: '50',
  currency: 'USD',
  ...over,
});

/** The page's words, as a reader sees them. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ')
    .trim();

const result = (over: Partial<ScenarioForm> = {}, rates: UsdRates | null = null) => {
  const { scenario } = readScenario(form(over));
  return text(
    renderToStaticMarkup(
      createElement(ExperimentResult, { scenario: scenario as ExperimentScenario, rates }),
    ),
  );
};

describe('the result of an experiment estimate', () => {
  it('shows 20 more orders and $1,000 for 10,000 sessions, 2.0% to 2.2% and $50', () => {
    const shown = result();
    expect(shown).toContain('Baseline orders 200 / month');
    expect(shown).toContain('Change in orders +20 / month');
    expect(shown).toContain('Incremental monthly revenue +$1,000');
  });

  it('shows the inputs beside it and calls the target an assumption', () => {
    const shown = result();
    expect(shown).toContain(
      'Your inputs: 10,000 eligible sessions a month, baseline 2%, target 2.2% (your assumption, +10% relative), $50.00 average order value.',
    );
    expect(shown).toContain('first orders only, not subscription renewals');
  });

  it('shows no change when the target equals the baseline', () => {
    const shown = result({ target: '2' });
    expect(shown).toContain('Change in orders 0 / month');
    expect(shown).toContain('Incremental monthly revenue $0.00');
    expect(shown).toContain('nothing changes');
  });

  it('shows a loss when the target is lower', () => {
    const shown = result({ target: '1.8' });
    expect(shown).toContain('Change in orders −20 / month');
    expect(shown).toContain('Incremental monthly revenue −$1,000');
    expect(shown).toContain('−10% relative');
    expect(shown).toContain('loses sales');
  });

  it('converts another currency to US dollars and says how', () => {
    const shown = result({ aov: '40', currency: 'GBP' }, RATES);
    expect(shown).toContain('Incremental monthly revenue ≈ +$1,000');
    expect(shown).toContain('$50.00 average order value (≈ converted from GBP 40.00)');
    expect(shown).toContain('European Central Bank reference rate of Dec 7, 2026');
  });

  it('keeps the exact amount and its code when there is no exchange rate', () => {
    for (const rates of [null, RATES]) {
      const shown = result({ aov: '5000', currency: 'PKR' }, rates);
      expect(shown).toContain('Incremental monthly revenue +PKR 100,000');
      expect(shown).not.toMatch(/\$|≈|converted/);
    }
  });
});

describe('reading the form', () => {
  it('starts from the store’s rate and order value, never its sessions or a target', () => {
    expect(startingForm(METRICS)).toEqual({
      sessions: '',
      baseline: '2.15',
      target: '',
      aov: '64.5',
      currency: 'USD',
    });
    expect(startingForm(null)).toEqual({
      sessions: '',
      baseline: '',
      target: '',
      aov: '',
      currency: 'USD',
    });
  });

  it('gives no estimate until all four numbers are there', () => {
    for (const field of ['sessions', 'baseline', 'target', 'aov'] as const)
      expect(readScenario(form({ [field]: ' ' }))).toEqual({
        scenario: null,
        missing: [field],
        invalid: [],
      });
  });

  it.each([
    ['sessions', '10,000', 'eligibleSessions', 10_000],
    ['sessions', '10.000', 'eligibleSessions', 10_000],
    ['sessions', '10 000', 'eligibleSessions', 10_000],
    ['target', '2,2', 'targetRate', 0.022],
    ['target', '2.2 %', 'targetRate', 0.022],
    ['target', '0', 'targetRate', 0],
    ['aov', '49,99', 'aov', 49.99],
    ['aov', '1,250.50', 'aov', 1250.5],
    ['aov', '1,250', 'aov', 1250],
  ] as const)('reads %s “%s”', (field, typed, key, value) => {
    expect(readScenario(form({ [field]: typed })).scenario?.[key]).toBeCloseTo(value, 10);
  });

  it.each([
    ['sessions', '10.5'],
    ['sessions', '0'],
    ['sessions', '-100'],
    ['baseline', '0'],
    ['baseline', '100'],
    ['target', '-1'],
    ['target', '250'],
    ['target', 'two'],
    ['aov', '0'],
    ['aov', '1.250'],
    ['aov', '$50'],
  ] as const)('refuses %s “%s” instead of guessing', (field, typed) => {
    expect(readScenario(form({ [field]: typed }))).toEqual({
      scenario: null,
      missing: [],
      invalid: [field],
    });
  });
});

const idea = (over: Partial<TestIdea>): TestIdea => ({
  findingId: 'f1',
  checkId: 'pdp.sticky_atc',
  category: 'product_page',
  title: 'Sticky add to cart',
  hypothesis: 'If we add a bar, add-to-cart rate will increase.',
  primaryMetric: 'Product-page add-to-cart rate',
  guardrail: 'Conversion rate',
  level: 'P0',
  ...over,
});

describe('where the estimate appears', () => {
  const strategy = {
    tests: [
      idea({}),
      idea({ findingId: 'f2', category: 'aov_levers', primaryMetric: 'Average order value' }),
    ],
  } as CroStrategy;
  const inputs = { metrics: METRICS, rates: null };

  it('is offered on tests measured by purchases, not on tests measured by order value', () => {
    const html = renderToStaticMarkup(createElement(TestsSection, { strategy, inputs }));
    expect(html.match(/data-testid="experiment-estimate"/g)).toHaveLength(1);
    expect(text(html)).toContain('measured by order value');
  });

  it('is absent without the owner’s or an admin’s inputs', () => {
    const html = renderToStaticMarkup(createElement(TestsSection, { strategy }));
    expect(html).not.toMatch(/experiment-estimate|Estimate this experiment|order value, so/);
  });

  it('asks for what is missing and keeps the scenario apart from the study-based estimates', () => {
    const shown = text(renderToStaticMarkup(createElement(ExperimentEstimate, { inputs })));
    expect(shown).toContain(
      'Enter eligible monthly sessions and target purchase rate to see the estimate.',
    );
    expect(shown).toContain('The whole store has 42,000.');
    expect(shown).toContain('separate from the study-based revenue estimates');
    expect(shown).not.toContain('Incremental monthly revenue');
  });
});

describe('the invitation to add store numbers', () => {
  const uplift = { metric: 'conversion_rate', low: 0.05, high: 0.1, source: {} };
  const studied = { status: 'fail', uplift };
  const unstudied = { status: 'warning', uplift: null };
  const invite = (findings: Array<{ status: string; uplift: unknown }>, canEdit = true) =>
    text(
      renderToStaticMarkup(
        createElement(RevenueSection, {
          data: {
            findings,
            metrics: null,
            revenue: null,
            store: { id: 's1' },
          } as unknown as ReportData,
          print: false,
          canEdit,
        }),
      ),
    );

  it('promises an estimate only for the open findings with a published study', () => {
    const shown = invite([studied, studied, unstudied, { status: 'pass', uplift }]);
    expect(shown).toContain('A published study backs 2 of the 3 open findings.');
    expect(shown).toContain('for those 2, with the study. The others show no estimate.');
    expect(shown).not.toMatch(/every finding/i);
  });

  it('says so when no open finding can have an estimate', () => {
    const shown = invite([unstudied]);
    expect(shown).toContain('none can show a revenue estimate');
    expect(shown).not.toMatch(/every finding/i);
  });

  it('shows nothing to someone who cannot edit', () => {
    expect(invite([studied], false)).toBe('');
  });
});
