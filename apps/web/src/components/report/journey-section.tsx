import { Footprints, MousePointerClick } from 'lucide-react';
import { Badge } from '@storelens/ui';
import type { Journey, JourneyPopup, JourneyStep, MeasurementStatus } from '@/lib/journey';
import { issueAnchor } from '@/lib/report-model';
import { DashboardSection, Panel } from './dashboard-sections';

const POPUP_LABEL: Record<string, string> = {
  newsletter: 'Email sign-up popup',
  discount: 'Discount popup',
  cookie: 'Cookie banner',
  age_gate: 'Age check',
  geo: 'Country / currency popup',
  other: 'Popup',
};

const MEASURE_TONE = { yes: 'good', partial: 'warn', no: 'bad', unknown: 'neutral' } as const;
const MEASURE_LABEL = {
  yes: 'Installed',
  partial: 'Check set-up',
  no: 'Missing',
  unknown: 'Unknown',
};

const secs = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)}s`;

function PopupLine({ p }: { p: JourneyPopup }) {
  const details = [
    `appeared after ${secs(p.appearedAfterMs)}`,
    `covers ${Math.round(p.coverage * 100)}% of the screen`,
    p.hasOffer ? 'offers a discount' : null,
    p.hasEmailInput ? 'asks for an email' : null,
  ].filter(Boolean);
  return (
    <li className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-xs">
      <span className="font-medium">{POPUP_LABEL[p.kind] ?? 'Popup'}</span>{' '}
      <span className="text-muted-foreground">— {details.join(', ')}</span>
      {p.text ? (
        <p className="mt-1 italic text-muted-foreground">“{p.text.slice(0, 140)}”</p>
      ) : null}
      {p.screenshotUrl ? (
        <a
          href={p.screenshotUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block text-primary underline-offset-2 hover:underline print:hidden"
        >
          See the popup as shoppers saw it
        </a>
      ) : null}
    </li>
  );
}

function Step({ step, index, print }: { step: JourneyStep; index: number; print: boolean }) {
  const slow = step.loadTimeMs != null && step.loadTimeMs > 4000;
  return (
    <li
      className={
        step.screenshot ? 'relative grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]' : 'relative'
      }
    >
      {step.screenshot ? (
        <div className="flex sm:block">
          <a href={step.screenshot.url} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element -- stored capture, external host */}
            <img
              src={step.screenshot.url}
              alt={`${step.label}: what a ${step.device} shopper saw first`}
              width={160}
              height={Math.round((160 * step.screenshot.height) / step.screenshot.width)}
              loading={print ? 'eager' : 'lazy'}
              className="max-h-72 w-40 rounded-xl border border-border object-cover object-top"
            />
          </a>
        </div>
      ) : null}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {index + 1}
          </span>
          <h3 className="font-semibold">{step.label}</h3>
          <Badge tone="neutral">{step.device === 'mobile' ? 'Mobile' : 'Desktop'}</Badge>
          {step.loadTimeMs != null ? (
            <Badge tone={slow ? 'warn' : 'neutral'}>Loaded in {secs(step.loadTimeMs)}</Badge>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Shopper’s goal:</span> {step.goal}
        </p>
        <a
          href={step.url}
          target="_blank"
          rel="noreferrer"
          className="mt-0.5 block truncate text-xs text-muted-foreground hover:underline"
        >
          {step.url}
        </a>

        {step.popups.length ? (
          <ul className="mt-3 space-y-1.5">
            {step.popups.map((p, i) => (
              <PopupLine key={i} p={p} />
            ))}
          </ul>
        ) : null}
        {step.atcCoveredBy ? (
          <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs">
            <span className="font-medium">Add to cart is covered</span> by “{step.atcCoveredBy}” —
            taps can open the widget instead of adding the product.
          </p>
        ) : null}

        {step.friction.length ? (
          <div className="mt-3">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Where this step loses shoppers
            </div>
            <ul className="mt-1.5 space-y-1 text-sm">
              {step.friction.map((f) => (
                <li key={f.checkId} className="flex items-start gap-2">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${f.status === 'fail' ? 'bg-destructive' : 'bg-warning'}`}
                    aria-hidden
                  />
                  <a href={`#${issueAnchor(f.checkId)}`} className="hover:underline">
                    {f.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : step.hiddenFriction === 0 && !step.popups.length && !step.atcCoveredBy ? (
          <p className="mt-3 text-sm text-success">No friction found on this step.</p>
        ) : null}
        {step.hiddenFriction > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            +{step.hiddenFriction} more friction point{step.hiddenFriction === 1 ? '' : 's'} on this
            step in the full report.
          </p>
        ) : null}
      </div>
    </li>
  );
}

function MeasurementStrip({ items }: { items: MeasurementStatus[] }) {
  if (items.every((m) => m.status === 'unknown')) return null;
  return (
    <Panel className="mb-6 p-4 sm:p-5">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <MousePointerClick className="h-4 w-4 text-primary" aria-hidden />
        Can this store see where shoppers leave?
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {items.map((m) => (
          <li key={m.key} className="rounded-xl border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{m.label}</span>
              <Badge tone={MEASURE_TONE[m.status]}>{MEASURE_LABEL[m.status]}</Badge>
            </div>
            {m.detail ? <p className="mt-1.5 text-xs text-muted-foreground">{m.detail}</p> : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        Real bounce and exit rates per page live in your analytics — we cannot see them from outside
        the store. The journey below shows where shoppers are most likely to drop off, based on what
        we observed.
      </p>
    </Panel>
  );
}

export function JourneySection({ journey, print = false }: { journey: Journey; print?: boolean }) {
  if (journey.steps.length === 0) return null;
  return (
    <DashboardSection
      id="journey"
      icon={<Footprints className="h-4 w-4" aria-hidden />}
      eyebrow="Mystery shopper"
      title="We shopped your store like a first-time visitor"
      subtitle="A new shopper on a phone, from the homepage to the cart: what they saw first, what interrupted them, and where each step can lose the sale."
    >
      <MeasurementStrip items={journey.measurement} />
      <ol className="space-y-8">
        {journey.steps.map((s, i) => (
          <Step key={s.key} step={s} index={i} print={print} />
        ))}
      </ol>
    </DashboardSection>
  );
}
