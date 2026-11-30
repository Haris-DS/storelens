'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from './cn';
import { scoreColor } from './score-color';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(m.matches);
    update();
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** Count from 0 to `target` once, easing out (skipped with reduced motion). */
function useCountUp(target: number | null, durationMs: number, enabled: boolean): number | null {
  const [value, setValue] = useState<number | null>(enabled ? 0 : target);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (target == null || !enabled) {
      setValue(target);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [target, durationMs, enabled]);
  return value;
}

export interface ScoreDialProps {
  score: number | null;
  size?: number;
  stroke?: number;
  /** Accessible name, e.g. "Overall score". */
  label: string;
  /** Small caption under the number (e.g. "/100" or a verdict). */
  caption?: string;
  /** Animate the reveal (off for print). */
  animate?: boolean;
  className?: string;
}

/**
 * Score ring with an animated reveal: the arc sweeps and the number counts up on mount.
 * 270° gauge (open at the bottom) reads as an instrument rather than a progress spinner.
 */
export function ScoreDial({
  score,
  size = 168,
  stroke = 12,
  label,
  caption = '/100',
  animate = true,
  className,
}: ScoreDialProps) {
  const reduced = usePrefersReducedMotion();
  const run = animate && !reduced;
  const shown = useCountUp(score, 1100, run);
  const [mounted, setMounted] = useState(!run);
  useEffect(() => {
    if (!run) return;
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, [run]);

  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const arc = circ * 0.75;
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const color = scoreColor(score);

  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={score == null ? `${label}: not available` : `${label}: ${score} out of 100`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        className="-rotate-[225deg]"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--muted)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arc} ${circ}`}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arc} ${circ}`}
          strokeDashoffset={mounted ? arc * (1 - pct) : arc}
          style={{
            transition: run ? 'stroke-dashoffset 1.1s cubic-bezier(0.2,0.7,0.2,1)' : undefined,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="font-semibold tabular-nums tracking-tight"
          style={{ fontSize: size * 0.3, lineHeight: 1 }}
        >
          {shown ?? '—'}
        </span>
        {caption ? (
          <span
            className="mt-1 text-xs text-muted-foreground"
            style={{ fontSize: Math.max(11, size * 0.075) }}
          >
            {caption}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Thin horizontal score bar with the same semantic colouring and a reveal transition. */
export function ScoreBar({ score, className }: { score: number | null; className?: string }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(score ?? 0));
    return () => cancelAnimationFrame(id);
  }, [score]);
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}
      aria-hidden
    >
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${w}%`, background: scoreColor(score) }}
      />
    </div>
  );
}
