'use client';

/**
 * Reusable dashboard charts (Growth Suite Phase 1). Colors come from the `--chart-*` CSS tokens
 * (validated light/dark palette in apps/web globals.css) so every chart follows the theme.
 * Rules applied throughout: one y-axis, 2px lines, recessive grid, crosshair/hover tooltips,
 * comparison period drawn as a dashed neutral line, values formatted by @storelens/analytics.
 */
import { useId, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatDay,
  formatPercent,
  formatValue,
  type SeriesPoint,
  type ValueFormat,
} from '@storelens/analytics';

const AXIS_TICK = { fill: 'var(--chart-axis)', fontSize: 12 };
/** Below this chart width, ranked-bar tooltips are pinned to the chart's left edge. */
const NARROW_CHART_PX = 400;

/** Compact axis labels: 12.4k, $3.2k, 2.1%. */
function axisLabel(value: number, format: ValueFormat, currency: string): string {
  if (format === 'percent') return formatPercent(value, 1);
  const abs = Math.abs(value);
  const compact =
    abs >= 1000 ? `${(value / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k` : `${Math.round(value)}`;
  if (format !== 'currency') return compact;
  // "$3.2k" for dollars; any other currency gets its ISO code, never its sign (ADR-017).
  const code = currency.trim().toUpperCase();
  return code === 'USD' ? `$${compact}` : `${code} ${compact}`;
}

function TooltipBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-card-foreground shadow-md">
      {children}
    </div>
  );
}

function Swatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-block h-0.5 w-4 align-middle"
      style={
        dashed
          ? {
              backgroundImage: `linear-gradient(90deg, ${color} 60%, transparent 0)`,
              backgroundSize: '6px 2px',
            }
          : { background: color }
      }
    />
  );
}

export type TrendMetric = 'sessions' | 'revenue' | 'conversionRate';

const PREVIOUS_KEY: Record<TrendMetric, keyof SeriesPoint> = {
  sessions: 'previousSessions',
  revenue: 'previousRevenue',
  conversionRate: 'previousConversionRate',
};

export interface TrendChartProps {
  data: SeriesPoint[];
  metric: TrendMetric;
  format: ValueFormat;
  currency: string;
  /** Name shown in the legend and tooltip, e.g. "Sessions". */
  label: string;
  /** Overlay the comparison period (dashed). */
  showCompare: boolean;
  height?: number;
}

/** Daily trend as an area (current period) with an optional dashed comparison line. */
export function TrendChart({
  data,
  metric,
  format,
  currency,
  label,
  showCompare,
  height = 240,
}: TrendChartProps) {
  const gradientId = useId().replace(/:/g, '');
  const prevKey = PREVIOUS_KEY[metric];
  const hasCompare = showCompare && data.some((d) => d[prevKey] != null);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Swatch color="var(--chart-1)" /> {label}
        </span>
        {hasCompare ? (
          <span className="flex items-center gap-1.5">
            <Swatch color="var(--chart-compare)" dashed /> Previous period
          </span>
        ) : null}
      </div>
      <div style={{ height }} role="img" aria-label={`${label} per day`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
              tickFormatter={(d: string) => formatDay(d, false)}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={52}
              // Areas encode magnitude from the baseline: the axis must start at zero.
              domain={[0, 'auto']}
              tickFormatter={(v: number) => axisLabel(v, format, currency)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--chart-axis)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as SeriesPoint | undefined;
                if (!active || !p) return null;
                const prev = p[prevKey] as number | null;
                return (
                  <TooltipBox>
                    <div className="font-medium">{formatDay(p.date)}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <Swatch color="var(--chart-1)" /> {label}:{' '}
                      <span className="font-semibold tabular-nums">
                        {formatValue(p[metric], format, currency)}
                      </span>
                    </div>
                    {hasCompare && prev != null && p.previousDate ? (
                      <div className="mt-0.5 flex items-center gap-2 text-muted-foreground">
                        <Swatch color="var(--chart-compare)" dashed /> {formatDay(p.previousDate)}:{' '}
                        <span className="tabular-nums">{formatValue(prev, format, currency)}</span>
                      </div>
                    ) : null}
                  </TooltipBox>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey={metric}
              stroke="var(--chart-1)"
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }}
              isAnimationActive={false}
            />
            {hasCompare ? (
              <Line
                type="monotone"
                dataKey={prevKey}
                stroke="var(--chart-compare)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
            ) : null}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export interface RankedBarDatum {
  key: string;
  label: string;
  value: number;
  /** Extra line in the tooltip, e.g. "CVR 2.4% · 3,120 sessions". */
  detail?: string;
}

export interface RankedBarsProps {
  data: RankedBarDatum[];
  format: ValueFormat;
  currency: string;
  /** Measure name for the tooltip and accessible label. */
  measure: string;
  height?: number;
}

/** Horizontal ranked bars (one hue: magnitude, not identity). Values are direct-labelled. */
export function RankedBars({ data, format, currency, measure, height }: RankedBarsProps) {
  const h = height ?? Math.max(120, data.length * 34 + 8);
  // Recharts keeps the tooltip right of the 120px label axis, so on a narrow chart it ran off
  // the screen. Below 400px it starts at the chart's left edge and wraps to the chart's width.
  const [narrow, setNarrow] = useState(false);
  return (
    <div style={{ height: h }} role="img" aria-label={`${measure} by segment`}>
      <ResponsiveContainer
        width="100%"
        height="100%"
        onResize={(width) => setNarrow(width < NARROW_CHART_PX)}
      >
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: 56, bottom: 0, left: 0 }}
          barCategoryGap={8}
        >
          <XAxis type="number" hide domain={[0, 'dataMax']} />
          <YAxis
            type="category"
            dataKey="label"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={120}
            interval={0}
          />
          <Tooltip
            position={narrow ? { x: 0 } : undefined}
            cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as RankedBarDatum | undefined;
              if (!active || !d) return null;
              return (
                <TooltipBox>
                  <div className="font-medium">{d.label}</div>
                  <div className="mt-1">
                    {measure}:{' '}
                    <span className="font-semibold tabular-nums">
                      {formatValue(d.value, format, currency)}
                    </span>
                  </div>
                  {d.detail ? <div className="mt-0.5 text-muted-foreground">{d.detail}</div> : null}
                </TooltipBox>
              );
            }}
          />
          <Bar
            dataKey="value"
            fill="var(--chart-1)"
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
            label={{
              position: 'right',
              fill: 'var(--chart-axis)',
              fontSize: 12,
              formatter: (v: unknown) =>
                typeof v === 'number' ? axisLabel(v, format, currency) : '',
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface DonutDatum {
  key: string;
  label: string;
  value: number;
}

const DONUT_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-compare)'];

/**
 * Share donut for ≤ 4 parts (more would break the validated palette: fold extras into
 * "Other" before calling). Every slice is named and valued in the legend beside it.
 */
export function DonutChart({ data, measure }: { data: DonutDatum[]; measure: string }) {
  const parts = data.slice(0, 4);
  const total = parts.reduce((a, d) => a + d.value, 0) || 1;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="h-40 w-40 shrink-0" role="img" aria-label={`${measure} share`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={parts}
              dataKey="value"
              nameKey="label"
              innerRadius="62%"
              outerRadius="100%"
              paddingAngle={1.5}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {parts.map((d, i) => (
                <Cell key={d.key} fill={DONUT_COLORS[i] ?? 'var(--chart-compare)'} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const d = payload?.[0]?.payload as DonutDatum | undefined;
                if (!active || !d) return null;
                return (
                  <TooltipBox>
                    <div className="font-medium">{d.label}</div>
                    <div className="mt-1 tabular-nums">
                      {formatPercent(d.value / total, 1)} of {measure.toLowerCase()}
                    </div>
                  </TooltipBox>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {parts.map((d, i) => (
          <li key={d.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span
                aria-hidden
                className="h-2.5 w-2.5 rounded-sm"
                style={{ background: DONUT_COLORS[i] ?? 'var(--chart-compare)' }}
              />
              {d.label}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {formatPercent(d.value / total, 0)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
