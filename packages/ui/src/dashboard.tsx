import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Lightbulb, Minus } from 'lucide-react';
import { TableScroller } from './table-scroller';
import {
  formatDelta,
  formatNumber,
  formatPercent,
  formatValue,
  kpiIsGood,
  type DataSource,
  type FunnelStep,
  type Kpi,
} from '@storelens/analytics';
import { cn } from './cn';
import { Badge, Card, CardContent, CardHeader, CardTitle } from './primitives';

/** KPI card with period-over-period delta, colored by whether the change is good news. */
export function KpiCard({ kpi, currency }: { kpi: Kpi; currency: string }) {
  const good = kpiIsGood(kpi);
  const Icon =
    kpi.delta == null || good === null ? Minus : kpi.delta > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs font-medium text-muted-foreground">{kpi.label}</div>
        <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
          {formatValue(kpi.value, kpi.format, currency)}
        </div>
        <div
          className={cn(
            'mt-1 flex items-center gap-1 text-xs tabular-nums',
            good === true && 'text-success-foreground dark:text-success',
            good === false && 'text-destructive',
            good === null && 'text-muted-foreground',
          )}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
          <span>
            {formatDelta(kpi.delta)}
            {kpi.previous != null ? (
              <span className="text-muted-foreground">
                {' '}
                vs {formatValue(kpi.previous, kpi.format, currency)}
              </span>
            ) : null}
          </span>
          {good !== null ? (
            <span className="sr-only">{good ? '(improvement)' : '(decline)'}</span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

/** The one-sentence takeaway under every chart. */
export function InsightLine({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm text-foreground">
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Card wrapper for a chart/table with a title, optional actions and the insight line. */
export function ChartCard({
  title,
  description,
  insight,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  insight?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description ? <p className="mt-1 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </CardHeader>
      <CardContent>
        {children}
        {insight ? <InsightLine>{insight}</InsightLine> : null}
      </CardContent>
    </Card>
  );
}

const SOURCE_LABEL: Record<DataSource, string> = {
  demo: 'Demo data',
  ga4: 'Google Analytics 4',
  shopify: 'Shopify Admin',
  woocommerce: 'WooCommerce',
};

/** Where the numbers come from; demo data is always flagged. */
export function SourceBadge({ source }: { source: DataSource }) {
  return (
    <Badge tone={source === 'demo' ? 'warn' : 'info'}>
      {source === 'demo' ? 'Demo data — not your store' : SOURCE_LABEL[source]}
    </Badge>
  );
}

/**
 * Funnel as labelled horizontal bars (HTML, not SVG: every number is visible text, so no
 * hover is needed to read it). The worst step is highlighted.
 */
export function FunnelChart({ steps }: { steps: FunnelStep[] }) {
  const worst = steps
    .slice(1)
    .reduce<FunnelStep | null>((a, b) => (!a || b.dropOff > a.dropOff ? b : a), null);
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.key}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="font-medium">{s.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {formatNumber(s.count)} · {formatPercent(s.rateFromStart, 1)} of sessions
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(1, s.rateFromStart * 100)}%`,
                background: 'var(--chart-1)',
              }}
            />
          </div>
          {i > 0 ? (
            <div
              className={cn(
                'mt-1 text-xs tabular-nums',
                worst?.key === s.key ? 'font-medium text-destructive' : 'text-muted-foreground',
              )}
            >
              {formatPercent(s.dropOff, 0)} drop-off from {steps[i - 1]?.label.toLowerCase()}
              {worst?.key === s.key ? ' — biggest leak' : ''}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

/** Plain, responsive data table (scrolls horizontally inside its card on phones). */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  highlight,
  empty = 'No data for this period.',
  label,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  highlight?: (row: T) => 'good' | 'bad' | null;
  empty?: string;
  /** Accessible name when the table scrolls sideways; defaults to "<first column> table". */
  label?: string;
}) {
  if (rows.length === 0)
    return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <TableScroller label={label ?? `${columns[0]?.header ?? 'Data'} table`} className="-mx-5 px-5">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn('py-2 font-medium', c.align === 'right' ? 'text-right' : 'text-left')}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const tone = highlight?.(row) ?? null;
            return (
              <tr
                key={rowKey(row)}
                className={cn(
                  'border-b border-border/60 last:border-0',
                  tone === 'good' && 'bg-success/10',
                  tone === 'bad' && 'bg-destructive/5',
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      'py-2 pr-3 last:pr-0',
                      c.align === 'right' ? 'text-right tabular-nums' : 'text-left',
                    )}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroller>
  );
}

/** Loading placeholder block. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-muted', className)} aria-hidden />;
}
