import type { ReactNode } from 'react';
import { formatMoney, formatMoneyRange } from '@storelens/shared';
import { Card, CardContent } from '@storelens/ui';
import type { ReportData } from '@/lib/report';
import { StoreMetricsForm } from './store-metrics-form';

function Section({
  id,
  title,
  subtitle,
  children,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 lg:scroll-mt-24">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

/**
 * Phase 2 (B1): "Where the money is". With store metrics: total addressable range, the top
 * findings by estimated value and the metrics form to adjust inputs. Without metrics: the form
 * only — no numbers are shown until the merchant provides them.
 */
export function RevenueSection({
  data,
  print,
  canEdit,
}: {
  data: ReportData;
  print: boolean;
  canEdit: boolean;
}) {
  const { metrics, revenue, store } = data;
  if (!metrics || !revenue) {
    if (!canEdit) return null;
    const open = data.findings.filter((f) => f.status === 'fail' || f.status === 'warning');
    const studied = open.filter((f) => f.uplift).length;
    return (
      <Section
        title="What are these problems costing you?"
        subtitle={
          studied > 0
            ? `A published study backs ${studied} of the ${open.length} open findings. Add three numbers from Shopify Analytics to see an estimated monthly revenue range for ${studied === 1 ? 'that one' : `those ${studied}`}, with the study. The others show no estimate.`
            : 'None of the open findings has a published study behind it, so none can show a revenue estimate. You can still save your numbers for later audits.'
        }
      >
        <Card>
          <CardContent className="p-5">
            <StoreMetricsForm storeId={store.id} initial={null} />
          </CardContent>
        </Card>
      </Section>
    );
  }
  const total = formatMoneyRange(
    revenue.total.lowMonthly,
    revenue.total.highMonthly,
    revenue.currency,
  );
  return (
    <Section
      title="Where the money is"
      subtitle={`Estimated monthly revenue at stake across ${revenue.estimatedCount} finding${revenue.estimatedCount === 1 ? '' : 's'} with a published uplift range${revenue.unestimatedCount ? ` (${revenue.unestimatedCount} more ${revenue.unestimatedCount === 1 ? 'has' : 'have'} no published range, so no estimate)` : ''}.`}
    >
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total addressable, per month
              </div>
              <div className="mt-1 text-3xl font-semibold tabular-nums" data-testid="revenue-total">
                ≈ {total}
              </div>
              <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                A ceiling, not a forecast: fixes overlap and the ranges come from published studies,
                not from your store. Baseline {metrics.monthlySessions.toLocaleString('en-US')}{' '}
                sessions × {(metrics.conversionRate * 100).toFixed(2)}% ×{' '}
                {formatMoney(revenue.aov, revenue.currency)} AOV
                {revenue.conversionNote ? ` (${revenue.conversionNote})` : ''}.
              </p>
            </div>
            {canEdit && !print ? (
              <details className="w-full">
                <summary className="cursor-pointer text-sm font-medium underline underline-offset-2">
                  Edit your numbers
                </summary>
                <div className="mt-3">
                  <StoreMetricsForm
                    storeId={store.id}
                    initial={{
                      monthlySessions: metrics.monthlySessions,
                      conversionRate: metrics.conversionRate,
                      aov: metrics.aov,
                      currency: metrics.currency,
                    }}
                  />
                </div>
              </details>
            ) : null}
          </div>
        </CardContent>
      </Card>
      {revenue.top.length > 0 ? (
        <ol className="space-y-2">
          {revenue.top.map((f, i) => (
            <li key={f.id}>
              <a
                href={`#f-${f.checkId.replace('.', '-')}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm hover:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="w-5 shrink-0 text-muted-foreground tabular-nums">{i + 1}.</span>
                  <span className="truncate font-medium">{f.personalizedTitle ?? f.title}</span>
                </span>
                <span className="shrink-0 tabular-nums">
                  ≈{' '}
                  {f.revenue
                    ? formatMoneyRange(
                        f.revenue.lowMonthly,
                        f.revenue.highMonthly,
                        f.revenue.currency,
                      )
                    : '—'}
                </span>
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          None of the open findings has a published uplift range yet, so no revenue estimate is
          shown.
        </p>
      )}
    </Section>
  );
}
