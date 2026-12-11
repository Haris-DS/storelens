'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RankedBarsProps, TrendChartProps } from '@storelens/ui';
import { lazyComponent } from '../lazy-component';

/**
 * The landing page's sample-analytics charts, loaded on demand (issue #64).
 *
 * Recharts is the largest client library on the landing page (~400 KB, ~115 KB gzipped) and these
 * charts sit far below the fold. They never render on the server anyway (ResponsiveContainer
 * measures its box in the browser), so the server HTML is unchanged: an empty box of the chart's
 * size. The library is downloaded only when the section comes within a screen or two of the
 * viewport, which keeps it off the critical path of the first load.
 */
// Until the chunk arrives, and if it fails to load (offline, a deploy in between), the reserved
// empty box stays: no error page.
const Nothing = () => null;
const LazyTrendChart = lazyComponent<TrendChartProps>(
  () =>
    import('@storelens/ui/charts').then(
      (m) => m.TrendChart,
      () => Nothing,
    ),
  Nothing,
).Component;
const LazyRankedBars = lazyComponent<RankedBarsProps>(
  () =>
    import('@storelens/ui/charts').then(
      (m) => m.RankedBars,
      () => Nothing,
    ),
  Nothing,
).Component;

/** How far below the viewport a chart starts loading. */
const PRELOAD_MARGIN = '800px 0px';
/**
 * Reserved sizes, kept in step with packages/ui/src/charts.tsx: TrendChart draws a one-line
 * legend (text-xs + mb-2, 24px) above a plot of `height` (default 240); RankedBars is
 * `height ?? max(120, rows * 34 + 8)` tall.
 */
const TREND_LEGEND_PX = 24;
const TREND_DEFAULT_HEIGHT = 240;

/**
 * Renders `children` once the box is near the viewport, or once the visitor presses Tab; until
 * then an empty box of `minHeight`.
 *
 * The Tab trigger is for keyboard users: Recharts makes each chart a tab stop, and moving focus can
 * jump past a box that is not near the viewport yet, which would skip the charts on the first pass.
 */
function NearViewport({ minHeight, children }: { minHeight: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(el);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') setNear(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [near]);
  // The reserved height matches the chart, so nothing moves when it appears.
  return (
    <div ref={ref} style={{ minHeight }}>
      {near ? children : null}
    </div>
  );
}

export function TrendChart(props: TrendChartProps) {
  return (
    <NearViewport minHeight={(props.height ?? TREND_DEFAULT_HEIGHT) + TREND_LEGEND_PX}>
      <LazyTrendChart {...props} />
    </NearViewport>
  );
}

export function RankedBars(props: RankedBarsProps) {
  return (
    <NearViewport minHeight={props.height ?? Math.max(120, props.data.length * 34 + 8)}>
      <LazyRankedBars {...props} />
    </NearViewport>
  );
}
