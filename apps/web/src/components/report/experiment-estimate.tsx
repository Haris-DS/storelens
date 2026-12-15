'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  conversionNote,
  estimateExperiment,
  formatMoney,
  metricsInUsd,
  type ExperimentScenario,
} from '@storelens/shared';
import {
  readScenario,
  SCENARIO_FIELDS,
  startingForm,
  type ScenarioField,
  type ScenarioForm,
} from '@/lib/experiment-scenario';
import type { ExperimentInputs } from '@/lib/report-data';
import { CURRENCIES } from './store-metrics-form';

const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 3 });
const relative = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const change = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

const FIELD =
  'rounded-md border border-input bg-background px-3 py-2 text-base aria-[invalid=true]:border-destructive pointer-fine:text-sm';

function joinNames(fields: ScenarioField[]): string {
  return new Intl.ListFormat('en-US').format(fields.map((f) => SCENARIO_FIELDS[f].name));
}

/**
 * "Estimate this experiment": the merchant's own what-if for one test, worked out in the browser
 * and never stored. Rendered only for the report's owner and admins. Its target is the merchant's
 * assumption, so it stays apart from the finding estimates, whose ranges come from studies.
 */
export function ExperimentEstimate({ inputs }: { inputs: ExperimentInputs }) {
  const id = useId();
  const [form, setForm] = useState<ScenarioForm>(() => startingForm(inputs.metrics));
  const { scenario, missing, invalid } = readScenario(form);
  const currencies = CURRENCIES.includes(form.currency)
    ? CURRENCIES
    : [form.currency, ...CURRENCIES];

  const field = (name: ScenarioField, label: string, hint: string, after?: ReactNode) => {
    const wrong = invalid.includes(name);
    return (
      <div>
        <label htmlFor={`${id}-${name}`} className="mb-1 block text-xs font-medium">
          {label}
        </label>
        <div className="flex gap-2">
          <input
            id={`${id}-${name}`}
            inputMode={name === 'sessions' ? 'numeric' : 'decimal'}
            autoComplete="off"
            value={form[name]}
            onChange={(e) => setForm({ ...form, [name]: e.target.value })}
            aria-invalid={wrong}
            aria-describedby={`${id}-${name}-hint`}
            className={`${FIELD} w-full min-w-0`}
          />
          {after}
        </div>
        <p
          id={`${id}-${name}-hint`}
          className={`mt-1 text-xs ${wrong ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {wrong ? SCENARIO_FIELDS[name].error : hint}
        </p>
      </div>
    );
  };

  return (
    <details
      className="group rounded-lg border border-dashed border-border"
      data-testid="experiment-estimate"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 font-medium [&::-webkit-details-marker]:hidden">
        Estimate this experiment
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-4 border-t border-dashed border-border p-3">
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
          {field(
            'sessions',
            'Eligible sessions / month',
            inputs.metrics
              ? `Only sessions that would see this test. The whole store has ${count.format(inputs.metrics.monthlySessions)}.`
              : 'Only sessions that would see this test, not the whole store.',
          )}
          {field(
            'aov',
            'Average order value',
            'First orders only, without later subscription renewals.',
            <select
              aria-label="Currency"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className={`${FIELD} shrink-0`}
            >
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>,
          )}
          {field(
            'baseline',
            'Baseline purchase rate %',
            inputs.metrics
              ? 'Orders ÷ those sessions. Filled in with your store-wide rate.'
              : 'Orders ÷ those sessions, as it is today.',
          )}
          {field('target', 'Target purchase rate %', 'Your assumption. No study backs it.')}
        </div>
        <div role="status">
          {scenario ? (
            <ExperimentResult scenario={scenario} rates={inputs.rates} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {missing.length > 0
                ? `Enter ${joinNames(missing)} to see the estimate.`
                : `Check ${joinNames(invalid)} to see the estimate.`}
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          This is your own scenario, not a forecast or a measured result. It is separate from the
          study-based revenue estimates and is not added to them. It is not saved, and it never
          appears in share links or PDFs.
        </p>
      </div>
    </details>
  );
}

/** The result beside the inputs it came from, in US dollars when there is a rate (ADR-017). */
export function ExperimentResult({
  scenario,
  rates,
}: {
  scenario: ExperimentScenario;
  rates: ExperimentInputs['rates'];
}) {
  const { metrics: shown, convertedFrom } = metricsInUsd(scenario, rates);
  const e = estimateExperiment(shown);
  const size = Math.abs(e.revenueChange);
  // Cents would suggest a precision that an assumption does not have.
  const money = formatMoney(size, shown.currency, size < 100 ? {} : { maximumFractionDigits: 0 });
  const sign = e.revenueChange > 0 ? '+' : e.revenueChange < 0 ? '−' : '';
  const aov = formatMoney(shown.aov, shown.currency);
  const rows: Array<[string, string]> = [
    ['Baseline orders', `${count.format(e.baselineOrders)} / month`],
    ['Change in orders', `${change.format(e.orderChange).replace('-', '−')} / month`],
    [
      'Incremental monthly revenue',
      `${convertedFrom && e.revenueChange !== 0 ? '≈ ' : ''}${sign}${money}`,
    ],
  ];
  return (
    <div className="space-y-3">
      <dl className="divide-y divide-border rounded-lg bg-muted/40 px-3 text-sm">
        {rows.map(([term, value], i) => (
          <div key={term} className="flex items-baseline justify-between gap-4 py-2">
            <dt className={i === 2 ? 'font-medium' : 'text-muted-foreground'}>{term}</dt>
            <dd className={`text-right tabular-nums ${i === 2 ? 'text-base font-semibold' : ''}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {shown.targetRate === shown.baselineRate ? (
        <p className="text-sm">The target equals the baseline, so nothing changes.</p>
      ) : shown.targetRate < shown.baselineRate ? (
        <p className="text-sm">The target is below the baseline, so this scenario loses sales.</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Your inputs: </span>
        {count.format(shown.eligibleSessions)} eligible sessions a month, baseline{' '}
        {percent.format(shown.baselineRate)}, target {percent.format(shown.targetRate)} (your
        assumption, {relative.format(e.relativeChange).replace('-', '−')} relative), {aov} average
        order value
        {convertedFrom
          ? ` (≈ converted from ${formatMoney(convertedFrom.aov, convertedFrom.currency)})`
          : ''}
        . Revenue counts first orders only, not subscription renewals.
        {convertedFrom
          ? ` Amounts in US dollars: ${conversionNote(convertedFrom.currency, rates)}.`
          : ''}
      </p>
    </div>
  );
}
