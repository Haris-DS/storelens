import type { ReactNode } from 'react';
import { formatDay, type DataSource, type DateRange } from '@storelens/analytics';
import { SourceBadge } from '@storelens/ui';

/** Title row shared by dashboard pages: title, period, data source, controls. */
export function DashboardHeader({
  title,
  description,
  source,
  range,
  compareRange,
  controls,
}: {
  title: string;
  description: string;
  source?: DataSource;
  range?: DateRange;
  compareRange?: DateRange | null;
  controls?: ReactNode;
}) {
  return (
    <div className="mb-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          {range ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {formatDay(range.start, false)} – {formatDay(range.end, false)}
              {compareRange
                ? ` · compared with ${formatDay(compareRange.start, false)} – ${formatDay(compareRange.end, false)}`
                : ''}
            </p>
          ) : null}
        </div>
        {source ? <SourceBadge source={source} /> : null}
      </div>
      {source === 'demo' ? (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning-foreground">
          These numbers are realistic sample data, not your store. Connecting Google Analytics 4,
          Shopify or WooCommerce (coming next) replaces them with your real figures.
        </p>
      ) : null}
      {controls}
    </div>
  );
}
