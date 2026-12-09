import {
  conversionNote,
  formatMoney,
  pctChange,
  snapshotInUsd,
  type StoreSnapshot,
  type UsdRates,
} from '@storelens/shared';
import { cn } from '@storelens/ui';

const money = (n: number, currency: string) =>
  formatMoney(n, currency, { maximumFractionDigits: n >= 1000 ? 0 : 2 });

function Delta({ value }: { value: number | null }) {
  if (value == null) return <span className="text-xs text-muted-foreground">no prior data</span>;
  return (
    <span className={cn('text-xs font-semibold', value >= 0 ? 'text-success' : 'text-destructive')}>
      {value >= 0 ? '▲' : '▼'} {Math.abs(value)}% vs previous 30 days
    </span>
  );
}

/**
 * Real store performance from the Shopify Admin API (last 30 days), in US dollars (ADR-017):
 * a store selling in another currency is converted with `rates` and says so.
 */
export function StorePerformance({
  snap: stored,
  rates,
}: {
  snap: StoreSnapshot;
  /** Required, so no page can forget it: pass `usdRatesFor(snap.currency)` (lib/fx.ts). */
  rates: UsdRates | null;
}) {
  const { snap, convertedFrom } = snapshotInUsd(stored, rates);
  const note = convertedFrom ? conversionNote(convertedFrom, rates) : '';
  const max = Math.max(1, ...snap.daily.map((d) => d.revenue));
  const prevAov =
    snap.previous && snap.previous.orders ? snap.previous.revenue / snap.previous.orders : null;
  const cards = [
    {
      label: 'Revenue (30 days)',
      value: money(snap.revenue, snap.currency),
      delta: pctChange(snap.revenue, snap.previous?.revenue),
    },
    {
      label: 'Orders',
      value: String(snap.orders),
      delta: pctChange(snap.orders, snap.previous?.orders),
    },
    {
      label: 'Average order value',
      value: snap.aov == null ? '—' : money(snap.aov, snap.currency),
      delta: snap.aov == null ? null : pctChange(snap.aov, prevAov),
    },
    {
      label: 'Refunds',
      value: money(snap.refunds, snap.currency),
      delta: null as number | null,
      hideDelta: true,
    },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-border/70 bg-background/40 p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">{c.label}</div>
            <div className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums">{c.value}</div>
            {'hideDelta' in c ? null : <Delta value={c.delta} />}
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-border/70 bg-background/40 p-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="uppercase tracking-wider">Daily revenue</span>
          <span>
            {snap.daily[0]?.date} → {snap.daily[snap.daily.length - 1]?.date}
          </span>
        </div>
        <div
          className="mt-3 flex h-36 items-end gap-[3px]"
          role="img"
          aria-label={`Daily revenue for the last ${snap.rangeDays} days, peak ${money(max, snap.currency)}`}
        >
          {snap.daily.map((d) => (
            <div
              key={d.date}
              title={`${d.date}: ${money(d.revenue, snap.currency)} · ${d.orders} orders`}
              className="flex-1 rounded-t bg-primary/70 hover:bg-primary"
              style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%` }}
            />
          ))}
        </div>
      </div>
      {snap.topProducts.length ? (
        <div className="rounded-2xl border border-border/70 bg-background/40 p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Top products (30 days)
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {snap.topProducts.map((p) => (
              <li key={p.title} className="flex items-center justify-between gap-3">
                <span className="truncate">{p.title}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {p.quantity} sold ·{' '}
                  <span className="font-medium text-foreground">
                    {money(p.revenue, snap.currency)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {note ? <p className="text-xs text-muted-foreground">Amounts {note}.</p> : null}
      {snap.truncated ? (
        <p className="text-xs text-muted-foreground">
          Showing the most recent 1,000 orders; totals are a lower bound for very high-volume
          stores.
        </p>
      ) : null}
    </div>
  );
}
