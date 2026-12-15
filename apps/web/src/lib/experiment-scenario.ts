import { ExperimentScenarioSchema, type ExperimentScenario } from '@storelens/shared';
import type { ExperimentInputs } from './report-data';

/** What the merchant typed into "Estimate this experiment". */
export interface ScenarioForm {
  sessions: string;
  baseline: string;
  target: string;
  aov: string;
  currency: string;
}
export type ScenarioField = Exclude<keyof ScenarioForm, 'currency'>;

export const SCENARIO_FIELDS: Record<ScenarioField, { name: string; error: string }> = {
  sessions: {
    name: 'eligible monthly sessions',
    error: 'Enter a whole number, such as 10000.',
  },
  baseline: {
    name: 'baseline purchase rate',
    error: 'Enter a percentage above 0 and below 100, such as 2.',
  },
  target: {
    name: 'target purchase rate',
    error: 'Enter a percentage from 0 to below 100, such as 2.2.',
  },
  aov: {
    name: 'average order value',
    error: 'Enter an amount, such as 50 or 1,250.50.',
  },
};

/** Percent as people write it, without trailing zeros: 0.0215 → "2.15". */
const percentText = (fraction: number): string => String(Number((fraction * 100).toFixed(3)));

/**
 * The form as it opens: the store's own rate and order value when this viewer may see them. The
 * sessions stay empty because the store's total is not the number that reaches one test, and so
 * does the target, which only the merchant can choose.
 */
export function startingForm(metrics: ExperimentInputs['metrics']): ScenarioForm {
  return {
    sessions: '',
    baseline: metrics ? percentText(metrics.conversionRate) : '',
    target: '',
    aov: metrics ? String(metrics.aov) : '',
    currency: metrics?.currency.toUpperCase() ?? 'USD',
  };
}

/*
 * Numbers are read only when they can mean one thing. "10.000" sessions and "2,2" percent are fine;
 * an amount such as "1.250" could be 1.25 or 1,250, so it is refused instead of guessed.
 */
const COUNT_RE = /^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/;
const PERCENT_RE = /^\d+(?:[.,]\d+)?%?$/;
const AMOUNT_RE = /^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?)$/;

const READERS: Record<ScenarioField, (text: string) => number> = {
  sessions: (t) => (COUNT_RE.test(t) ? Number(t.replace(/[.,]/g, '')) : NaN),
  baseline: (t) => (PERCENT_RE.test(t) ? Number(t.replace('%', '').replace(',', '.')) / 100 : NaN),
  target: (t) => READERS.baseline(t),
  aov: (t) =>
    !AMOUNT_RE.test(t)
      ? NaN
      : Number(/^\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '')),
};

export interface ReadScenario {
  /** Complete only when all four numbers are there and valid. */
  scenario: ExperimentScenario | null;
  missing: ScenarioField[];
  invalid: ScenarioField[];
}

export function readScenario(form: ScenarioForm): ReadScenario {
  const values = {} as Record<ScenarioField, number>;
  const missing: ScenarioField[] = [];
  const invalid: ScenarioField[] = [];
  const limits = ExperimentScenarioSchema.shape;
  const schemas = {
    sessions: limits.eligibleSessions,
    baseline: limits.baselineRate,
    target: limits.targetRate,
    aov: limits.aov,
  };
  for (const field of Object.keys(SCENARIO_FIELDS) as ScenarioField[]) {
    const text = form[field].replace(/\s/g, '');
    if (text === '') {
      missing.push(field);
      continue;
    }
    values[field] = READERS[field](text);
    if (!schemas[field].safeParse(values[field]).success) invalid.push(field);
  }
  const parsed = ExperimentScenarioSchema.safeParse({
    eligibleSessions: values.sessions,
    baselineRate: values.baseline,
    targetRate: values.target,
    aov: values.aov,
    currency: form.currency,
  });
  return { scenario: parsed.success ? parsed.data : null, missing, invalid };
}
