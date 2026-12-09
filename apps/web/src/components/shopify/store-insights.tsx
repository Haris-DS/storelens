import { CalendarDays, Clock, Globe2, Lightbulb, Percent, Repeat, ShoppingBag } from 'lucide-react';
import { countryName } from '@storelens/analytics';
import type { StoreInsights } from '@storelens/shared';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`);

function Bars({
  rows,
  label,
  value,
  format,
}: {
  rows: Array<{ key: string; value: number }>;
  label: (k: string) => string;
  value?: (n: number) => string;
  format?: 'share';
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-2 text-xs">
          <span className="w-28 shrink-0 truncate text-muted-foreground">{label(r.key)}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
            />
          </span>
          <span className="w-14 shrink-0 text-right tabular-nums">
            {format === 'share' ? pct(r.value) : (value?.(r.value) ?? r.value)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Stat({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
      {hint ? <div className="text-[11px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

/**
 * "Store data analysis" from the store's real orders (last 30 days): where sales come from,
 * when shoppers buy, discount dependence, returning customers, refunds and plain findings.
 */
export function StoreInsightsPanel({ insights }: { insights: StoreInsights }) {
  if (insights.orders === 0)
    return (
      <p className="text-sm text-muted-foreground">No orders in the last 30 days to analyse.</p>
    );
  const bestHours = [...insights.byHour].sort((a, b) => b.orders - a.orders).slice(0, 6);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Stat
          icon={<Repeat className="h-3.5 w-3.5" aria-hidden />}
          label="Returning customers"
          value={pct(insights.returningShare)}
          hint={insights.returningShare === null ? 'Needs read_customers access' : 'of orders'}
        />
        <Stat
          icon={<Percent className="h-3.5 w-3.5" aria-hidden />}
          label="Orders with a discount"
          value={pct(insights.discountedShare)}
          hint={
            insights.avgDiscountRate ? `${pct(insights.avgDiscountRate)} off on average` : undefined
          }
        />
        <Stat
          icon={<ShoppingBag className="h-3.5 w-3.5" aria-hidden />}
          label="Items per order"
          value={insights.itemsPerOrder === null ? '—' : String(insights.itemsPerOrder)}
        />
        <Stat
          icon={<Percent className="h-3.5 w-3.5" aria-hidden />}
          label="Refunded"
          value={pct(insights.refundRate)}
          hint="of revenue"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Globe2 className="h-4 w-4 text-primary" aria-hidden /> Orders by country
          </h4>
          <Bars
            rows={insights.byCountry.slice(0, 6).map((c) => ({ key: c.code, value: c.share }))}
            label={(k) => (k === 'unknown' ? 'Unknown' : (countryName(k) ?? k))}
            format="share"
          />
          <h4 className="mb-2 mt-4 text-sm font-semibold">Sales channels</h4>
          <Bars
            rows={insights.byChannel.slice(0, 4).map((c) => ({ key: c.channel, value: c.share }))}
            label={(k) => k}
            format="share"
          />
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarDays className="h-4 w-4 text-primary" aria-hidden /> Orders by weekday
          </h4>
          <Bars
            rows={insights.byWeekday.map((d) => ({ key: String(d.day), value: d.orders }))}
            label={(k) => WEEKDAYS[Number(k)] ?? k}
          />
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Clock className="h-4 w-4 text-primary" aria-hidden /> Busiest hours (shop time)
          </h4>
          <Bars
            rows={bestHours.map((h) => ({ key: String(h.hour), value: h.orders }))}
            label={(k) => `${k.padStart(2, '0')}:00`}
          />
        </div>
      </div>

      {insights.findings.length > 0 ? (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Lightbulb className="h-4 w-4 text-primary" aria-hidden /> What the data says
          </h4>
          <ul className="space-y-1.5 text-sm">
            {insights.findings.map((f) => (
              <li key={f}>• {f}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
